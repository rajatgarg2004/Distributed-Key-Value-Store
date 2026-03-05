const express = require('express');
const config = require('./config');
const chaosMonkey = require('./ChaosMonkey');

class Server {
    constructor(raftNode, kvStore) {
        this.raftNode = raftNode;
        this.kvStore = kvStore;
        this.app = express();

        // Inject ChaosMonkey
        this.app.use(chaosMonkey.expressMiddleware());

        this.app.use(express.json());
        this.setupRoutes();
    }

    setupRoutes() {
        // Raft RPC Endpoints
        this.app.post('/raft/request-vote', (req, res) => {
            const result = this.raftNode.handleRequestVote(req.body);
            res.json(result);
        });

        this.app.post('/raft/append-entries', (req, res) => {
            const result = this.raftNode.handleAppendEntries(req.body);
            res.json(result);
        });

        // Client API
        this.app.get('/kv/:key', (req, res) => {
            const key = req.params.key;
            // Technically a linearizable read requires contacting the leader, 
            // but for simplicity we allow stale reads from followers.
            const value = this.kvStore.get(key);

            if (value !== undefined) {
                res.json({ key, value });
            } else {
                res.status(404).json({ error: 'Key not found' });
            }
        });

        this.app.post('/kv/:key', async (req, res) => {
            const key = req.params.key;
            const { value } = req.body;

            if (this.raftNode.state !== 'LEADER') {
                // Return redirect information to the client
                if (this.raftNode.leaderId) {
                    res.status(307).json({
                        error: 'Not leader',
                        leaderId: this.raftNode.leaderId
                    });
                } else {
                    res.status(503).json({ error: 'No leader elected yet' });
                }
                return;
            }

            try {
                await this.kvStore.set(key, value);
                res.json({ success: true, key, value });
            } catch (err) {
                res.status(500).json({ error: err.message });
            }
        });

        // Status Endpoint
        this.app.get('/status', (req, res) => {
            res.json({
                nodeId: config.NODE_ID,
                state: this.raftNode.state,
                term: this.raftNode.storage.currentTerm,
                leaderId: this.raftNode.leaderId,
                commitIndex: this.raftNode.commitIndex,
                lastLogIndex: this.raftNode.storage.getLastLogIndex()
            });
        });
    }

    start() {
        this.app.listen(config.PORT, () => {
            console.log(`Server listening on port ${config.PORT}`);
        });
    }
}

module.exports = Server;
