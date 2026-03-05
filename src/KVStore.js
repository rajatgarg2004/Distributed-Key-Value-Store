class KVStore {
    constructor(raftNode) {
        this.raftNode = raftNode;
        this.store = new Map();

        // Listen for committed state machine commands from the Raft node
        this.raftNode.on('commit', (entry) => {
            this.applyCommand(entry.command);
        });
    }

    applyCommand(command) {
        if (!command) return;

        const { op, key, value } = command;
        if (op === 'SET') {
            this.store.set(key, value);
            console.log(`Applied SET: ${key} = ${value}`);
        } else if (op === 'DELETE') {
            this.store.delete(key);
            console.log(`Applied DELETE: ${key}`);
        }
    }

    get(key) {
        return this.store.get(key);
    }

    async set(key, value) {
        const command = { op: 'SET', key, value };
        await this.raftNode.executeCommand(command);
    }

    async delete(key) {
        const command = { op: 'DELETE', key };
        await this.raftNode.executeCommand(command);
    }
}

module.exports = KVStore;
