#!/usr/bin/env node
const yargs = require('yargs/yargs');
const { hideBin } = require('yargs/helpers');
const axios = require('axios');

const NODES = [
    'http://localhost:3001',
    'http://localhost:3002',
    'http://localhost:3003'
];

async function getClient(url) {
    return axios.create({ baseURL: url });
}

async function requestWithFailover(method, path, data = null) {
    for (const nodeUrl of NODES) {
        try {
            const client = await getClient(nodeUrl);
            let response;
            if (method === 'GET') {
                response = await client.get(path);
            } else if (method === 'POST') {
                response = await client.post(path, data);
            }

            return { success: true, nodeUrl, data: response.data };
        } catch (error) {
            if (error.response && error.response.status === 307) {
                // Redirect to leader
                const leaderId = error.response.data.leaderId;
                // leaderId is like 'node1', we don't know its exact port out of the box in this script 
                // but we know node1 -> 3001, node2 -> 3002, node3 -> 3003 for docker-compose mapping
                const leaderNum = leaderId.replace('node', '');
                const leaderUrl = `http://localhost:300${leaderNum}`;
                console.log(`Redirecting to leader: ${leaderUrl}`);
                try {
                    const leaderClient = await getClient(leaderUrl);
                    let leaderResponse;
                    if (method === 'GET') {
                        leaderResponse = await leaderClient.get(path);
                    } else if (method === 'POST') {
                        leaderResponse = await leaderClient.post(path, data);
                    }
                    return { success: true, nodeUrl: leaderUrl, data: leaderResponse.data };
                } catch (e) {
                    console.log(`Error contacting leader (${leaderUrl}): ${e.message}`);
                }
            } else if (error.response && error.response.status === 404) {
                return { success: false, status: 404, message: 'Key not found' };
            }
            console.log(`Node ${nodeUrl} unreachable/error: ${error.message}. Trying next...`);
        }
    }
    return { success: false, message: 'All nodes failed or no leader elected' };
}

yargs(hideBin(process.argv))
    .command('get <key>', 'Get a value by key', (yargs) => {
        return yargs.positional('key', {
            describe: 'key to fetch',
            type: 'string'
        });
    }, async (argv) => {
        const res = await requestWithFailover('GET', `/kv/${argv.key}`);
        if (res.success) {
            console.log(`Value from ${res.nodeUrl}:`, res.data.value);
        } else if (res.status === 404) {
            console.log('Not Found');
        } else {
            console.error('Error fetching value:', res.message);
        }
    })
    .command('set <key> <value>', 'Set a value for a key', (yargs) => {
        return yargs.positional('key', {
            describe: 'key to set',
            type: 'string'
        }).positional('value', {
            describe: 'value to set',
            type: 'string'
        });
    }, async (argv) => {
        const res = await requestWithFailover('POST', `/kv/${argv.key}`, { value: argv.value });
        if (res.success) {
            console.log(`Successfully set on ${res.nodeUrl}`);
        } else {
            console.error('Error setting value:', res.message);
        }
    })
    .command('status', 'Get cluster status', async (argv) => {
        for (const nodeUrl of NODES) {
            try {
                const res = await axios.get(`${nodeUrl}/status`);
                console.log(`${nodeUrl}:`, res.data);
            } catch (e) {
                console.log(`${nodeUrl}: UNREACHABLE`);
            }
        }
    })
    .demandCommand(1)
    .help()
    .argv;
