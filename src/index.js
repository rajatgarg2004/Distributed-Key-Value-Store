const config = require('./config');
const Storage = require('./Storage');
const RaftNode = require('./RaftNode');
const KVStore = require('./KVStore');
const Server = require('./Server');

console.log(`Starting Distributed Key-Value Store on port ${config.PORT}`);
console.log(`Node ID: ${config.NODE_ID}`);
console.log(`Peers: ${JSON.stringify(config.PEERS)}`);
console.log(`Log File: ${config.LOG_FILE}`);

const storage = new Storage(config.LOG_FILE);
const raftNode = new RaftNode(storage);
const kvStore = new KVStore(raftNode);
const server = new Server(raftNode, kvStore);

server.start();
