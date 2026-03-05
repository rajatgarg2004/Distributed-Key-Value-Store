const EventEmitter = require('events');
const axios = require('axios');
const config = require('./config');

const STATE = {
    FOLLOWER: 'FOLLOWER',
    CANDIDATE: 'CANDIDATE',
    LEADER: 'LEADER'
};

class RaftNode extends EventEmitter {
    constructor(storage) {
        super();
        this.storage = storage;
        this.state = STATE.FOLLOWER;

        // Volatile state on all servers
        this.commitIndex = 0;
        this.lastApplied = 0;

        // Volatile state on leaders (reinitialized after election)
        this.nextIndex = {};
        this.matchIndex = {};

        this.electionTimer = null;
        this.heartbeatTimer = null;

        this.leaderId = null;

        console.log(`Node ${config.NODE_ID} initialized in term ${this.storage.currentTerm}`);
        this.resetElectionTimeout();
    }

    getRandomElectionTimeout() {
        return Math.floor(Math.random() * (config.ELECTION_TIMEOUT_MAX - config.ELECTION_TIMEOUT_MIN + 1)) + config.ELECTION_TIMEOUT_MIN;
    }

    resetElectionTimeout() {
        if (this.electionTimer) clearTimeout(this.electionTimer);
        this.electionTimer = setTimeout(() => this.startElection(), this.getRandomElectionTimeout());
    }

    resetHeartbeatTimeout() {
        if (this.heartbeatTimer) clearTimeout(this.heartbeatTimer);
        this.heartbeatTimer = setTimeout(() => this.sendHeartbeats(), config.HEARTBEAT_INTERVAL);
    }

    startElection() {
        this.state = STATE.CANDIDATE;
        this.storage.currentTerm++;
        this.storage.votedFor = config.NODE_ID;
        this.leaderId = null;

        console.log(`Node ${config.NODE_ID} starting election for term ${this.storage.currentTerm}`);

        let votesGranted = 1; // Voted for self

        this.resetElectionTimeout(); // Reset timer in case election splits

        const lastLogIndex = this.storage.getLastLogIndex();
        const lastLogTerm = this.storage.getLastLogTerm();

        config.PEERS.forEach(peer => {
            const peerUrl = `http://${peer.host}:${peer.port}/raft/request-vote`;
            axios.post(peerUrl, {
                term: this.storage.currentTerm,
                candidateId: config.NODE_ID,
                lastLogIndex,
                lastLogTerm
            }).then(res => {
                const data = res.data;
                this.checkTerm(data.term);

                if (this.state === STATE.CANDIDATE && data.voteGranted) {
                    votesGranted++;
                    // Majority is (peers + self) / 2 + 1
                    if (votesGranted > Math.floor((config.PEERS.length + 1) / 2)) {
                        this.becomeLeader();
                    }
                }
            }).catch(err => {
                // Peer might be down
                // console.error(`Error requesting vote from ${peerUrl}:`, err.message);
            });
        });
    }

    becomeLeader() {
        console.log(`Node ${config.NODE_ID} became LEADER for term ${this.storage.currentTerm}`);
        this.state = STATE.LEADER;
        this.leaderId = config.NODE_ID;

        if (this.electionTimer) clearTimeout(this.electionTimer);

        // Reinitialize volatile state
        config.PEERS.forEach(peer => {
            this.nextIndex[`${peer.host}:${peer.port}`] = this.storage.getLastLogIndex() + 1;
            this.matchIndex[`${peer.host}:${peer.port}`] = 0;
        });

        this.sendHeartbeats();
    }

    sendHeartbeats() {
        if (this.state !== STATE.LEADER) return;

        config.PEERS.forEach(peer => {
            this.sendAppendEntries(peer);
        });

        this.resetHeartbeatTimeout();
    }

    sendAppendEntries(peer) {
        const peerKey = `${peer.host}:${peer.port}`;
        const nextIdx = this.nextIndex[peerKey];

        // Log entries to send
        const entries = this.storage.log.filter(entry => entry.index >= nextIdx);

        const prevLogIndex = nextIdx - 1;
        const prevLogItem = this.storage.getLogItem(prevLogIndex);
        const prevLogTerm = prevLogItem ? prevLogItem.term : 0;

        const peerUrl = `http://${peer.host}:${peer.port}/raft/append-entries`;

        axios.post(peerUrl, {
            term: this.storage.currentTerm,
            leaderId: config.NODE_ID,
            prevLogIndex,
            prevLogTerm,
            entries,
            leaderCommit: this.commitIndex
        }).then(res => {
            const data = res.data;
            this.checkTerm(data.term);

            if (this.state !== STATE.LEADER) return;

            if (data.success) {
                if (entries.length > 0) {
                    this.nextIndex[peerKey] = entries[entries.length - 1].index + 1;
                    this.matchIndex[peerKey] = entries[entries.length - 1].index;
                    this.updateCommitIndex();
                }
            } else {
                // If AppendEntries fails because of log inconsistency: decrement nextIndex and retry
                this.nextIndex[peerKey] = Math.max(1, this.nextIndex[peerKey] - 1);
                this.sendAppendEntries(peer);
            }
        }).catch(err => {
            // Peer down
        });
    }

    updateCommitIndex() {
        // Find highest index N such that N > commitIndex, a majority of
        // matchIndex[i] >= N, and log[N].term == currentTerm

        for (let N = this.storage.getLastLogIndex(); N > this.commitIndex; N--) {
            const item = this.storage.getLogItem(N);
            if (item && item.term === this.storage.currentTerm) {
                let matchCount = 1; // Self
                config.PEERS.forEach(peer => {
                    const peerKey = `${peer.host}:${peer.port}`;
                    if (this.matchIndex[peerKey] >= N) {
                        matchCount++;
                    }
                });

                if (matchCount > Math.floor((config.PEERS.length + 1) / 2)) {
                    this.commitIndex = N;
                    this.applyLogs();
                    break;
                }
            }
        }
    }

    applyLogs() {
        while (this.lastApplied < this.commitIndex) {
            this.lastApplied++;
            const entry = this.storage.getLogItem(this.lastApplied);
            if (entry && entry.command) {
                // Emit event to update KVStore
                this.emit('commit', entry);
            }
        }
    }

    checkTerm(term) {
        if (term > this.storage.currentTerm) {
            console.log(`Node ${config.NODE_ID} stepping down to term ${term}`);
            this.storage.currentTerm = term;
            this.storage.votedFor = null;
            this.state = STATE.FOLLOWER;
            this.resetElectionTimeout();
            if (this.heartbeatTimer) clearTimeout(this.heartbeatTimer);
        }
    }

    // RPC Handlers
    handleRequestVote(reqData) {
        this.checkTerm(reqData.term);

        let voteGranted = false;

        const lastLogIndex = this.storage.getLastLogIndex();
        const lastLogTerm = this.storage.getLastLogTerm();

        const logIsUpToDate = (reqData.lastLogTerm > lastLogTerm) ||
            (reqData.lastLogTerm === lastLogTerm && reqData.lastLogIndex >= lastLogIndex);

        if (reqData.term < this.storage.currentTerm) {
            voteGranted = false;
        } else if ((this.storage.votedFor === null || this.storage.votedFor === reqData.candidateId) && logIsUpToDate) {
            voteGranted = true;
            this.storage.votedFor = reqData.candidateId;
            this.resetElectionTimeout();
        }

        return {
            term: this.storage.currentTerm,
            voteGranted
        };
    }

    handleAppendEntries(reqData) {
        this.checkTerm(reqData.term);

        let success = false;

        if (reqData.term < this.storage.currentTerm) {
            return { term: this.storage.currentTerm, success: false };
        }

        this.leaderId = reqData.leaderId;
        this.state = STATE.FOLLOWER;
        this.resetElectionTimeout();

        const prevLogItem = this.storage.getLogItem(reqData.prevLogIndex);

        // Reply false if log doesn't contain an entry at prevLogIndex whose term matches prevLogTerm
        if (reqData.prevLogIndex > 0 && (!prevLogItem || prevLogItem.term !== reqData.prevLogTerm)) {
            return { term: this.storage.currentTerm, success: false };
        }

        success = true;

        // If an existing entry conflicts with a new one (same index but different terms),
        // delete the existing entry and all that follow it
        if (reqData.entries && reqData.entries.length > 0) {
            let i = 0;
            while (i < reqData.entries.length) {
                const newEntry = reqData.entries[i];
                const existingEntry = this.storage.getLogItem(newEntry.index);

                if (existingEntry && existingEntry.term !== newEntry.term) {
                    this.storage.truncateLog(newEntry.index);
                    break;
                }
                if (!existingEntry) {
                    break;
                }
                i++;
            }

            // Append any new entries not already in the log
            const entriesToAppend = reqData.entries.slice(i);
            if (entriesToAppend.length > 0) {
                this.storage.appendLog(entriesToAppend);
            }
        }

        if (reqData.leaderCommit > this.commitIndex) {
            this.commitIndex = Math.min(reqData.leaderCommit, this.storage.getLastLogIndex());
            this.applyLogs();
        }

        return { term: this.storage.currentTerm, success };
    }

    // Client action
    async executeCommand(command) {
        if (this.state !== STATE.LEADER) {
            throw new Error(`Not leader. Leader is ${this.leaderId || 'unknown'}`);
        }

        const entry = {
            term: this.storage.currentTerm,
            index: this.storage.getLastLogIndex() + 1,
            command
        };

        this.storage.appendLog([entry]);
        // Update leader's match index for itself
        // Wait for commit
        return new Promise((resolve, reject) => {
            const onCommit = (committedEntry) => {
                if (committedEntry.index === entry.index) {
                    this.removeListener('commit', onCommit);
                    resolve();
                }
            };
            this.on('commit', onCommit);

            // Trigger heartbeat immediately to replicate faster
            this.sendHeartbeats();
        });
    }
}

module.exports = RaftNode;
