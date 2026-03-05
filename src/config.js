const fs = require('fs');
const path = require('path');

const config = {
    NODE_ID: process.env.NODE_ID || 'node1',
    PORT: parseInt(process.env.PORT || '3000', 10),
    PEERS: (process.env.PEERS || '').split(',').filter(Boolean).map(peer => {
        const [host, port] = peer.split(':');
        return { host, port: parseInt(port, 10) };
    }),
    LOG_FILE: process.env.LOG_FILE || path.join(__dirname, '../data/raft.log'),
    
    // Raft intervals
    ELECTION_TIMEOUT_MIN: 150,
    ELECTION_TIMEOUT_MAX: 300,
    HEARTBEAT_INTERVAL: 50,
};

module.exports = config;
