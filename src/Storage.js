const fs = require('fs');
const path = require('path');

class Storage {
    constructor(filePath) {
        this.filePath = filePath;
        this.state = {
            currentTerm: 0,
            votedFor: null,
            log: [{ term: 0, index: 0, command: null }] // Dummy entry to make logs 1-indexed
        };
        this.init();
    }

    init() {
        if (!fs.existsSync(path.dirname(this.filePath))) {
            fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
        }
        if (fs.existsSync(this.filePath)) {
            try {
                const data = fs.readFileSync(this.filePath, 'utf8');
                if (data) {
                    this.state = JSON.parse(data);
                }
            } catch (err) {
                console.error('Error reading log file:', err);
            }
        } else {
            this.save();
        }
    }

    save() {
        try {
            fs.writeFileSync(this.filePath, JSON.stringify(this.state), 'utf8');
        } catch (err) {
            console.error('Error writing log file:', err);
        }
    }

    get currentTerm() {
        return this.state.currentTerm;
    }

    set currentTerm(term) {
        this.state.currentTerm = term;
        this.save();
    }

    get votedFor() {
        return this.state.votedFor;
    }

    set votedFor(candidateId) {
        this.state.votedFor = candidateId;
        this.save();
    }

    get log() {
        return this.state.log;
    }

    appendLog(entries) {
        this.state.log.push(...entries);
        this.save();
    }

    truncateLog(fromIndex) {
        // Keep logs up to fromIndex - 1
        this.state.log = this.state.log.filter(entry => entry.index < fromIndex);
        this.save();
    }

    getLogItem(index) {
        return this.state.log.find(entry => entry.index === index);
    }

    getLastLogTerm() {
        if (this.state.log.length === 0) return 0;
        return this.state.log[this.state.log.length - 1].term;
    }

    getLastLogIndex() {
        if (this.state.log.length === 0) return 0;
        return this.state.log[this.state.log.length - 1].index;
    }
}

module.exports = Storage;
