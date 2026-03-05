const axios = require('axios');
const yargs = require('yargs/yargs');
const { hideBin } = require('yargs/helpers');
const { performance } = require('perf_hooks');

const NODES = [
    'http://localhost:3001',
    'http://localhost:3002',
    'http://localhost:3003'
];

async function findLeader() {
    for (const url of NODES) {
        try {
            const res = await axios.get(`${url}/status`, { timeout: 2000 });
            if (res.data.state === 'LEADER') {
                return url;
            } else if (res.data.leaderId) {
                const leaderNum = res.data.leaderId.replace('node', '');
                return `http://localhost:300${leaderNum}`;
            }
        } catch (e) {
            // Ignore, try next node
        }
    }
    return null;
}

async function runClient(clientId, durationMs, writeRatio, stats) {
    const endTime = performance.now() + durationMs;

    while (performance.now() < endTime) {
        let leaderUrl = await findLeader();
        if (!leaderUrl) {
            // If no leader, backoff and retry (crashes happen!)
            stats.errors++;
            await new Promise(r => setTimeout(r, 500));
            continue;
        }

        const isWrite = Math.random() < writeRatio;
        const key = `bench_key_${Math.floor(Math.random() * 100)}`;
        const startReq = performance.now();

        try {
            if (isWrite) {
                await axios.post(`${leaderUrl}/kv/${key}`, { value: `val_${clientId}_${Date.now()}` }, { timeout: 5000 });
                stats.writes++;
            } else {
                await axios.get(`${leaderUrl}/kv/${key}`, { timeout: 5000 });
                stats.reads++;
            }
            stats.success++;
            stats.latencySum += (performance.now() - startReq);
        } catch (err) {
            stats.errors++;

            // If it was a redirect, the leader changed right as we sent the request
            if (err.response && err.response.status === 307) {
                // Fast fail over on next loop
            } else {
                // Network error or timeout, backoff
                await new Promise(r => setTimeout(r, 100));
            }
        }
    }
}

async function main() {
    const argv = yargs(hideBin(process.argv))
        .option('clients', {
            type: 'number',
            description: 'Number of concurrent clients',
            default: 10
        })
        .option('duration', {
            type: 'number',
            description: 'Test duration in seconds',
            default: 15
        })
        .option('write-ratio', {
            type: 'number',
            description: 'Ratio of write operations (0 to 1)',
            default: 0.5
        })
        .help()
        .argv;

    console.log(`Starting benchmark with ${argv.clients} clients for ${argv.duration} seconds.`);
    console.log(`Write ratio: ${argv['write-ratio'] * 100}%`);
    console.log(`Targeting cluster nodes: ${NODES.join(', ')}\n`);

    const stats = {
        reads: 0,
        writes: 0,
        success: 0,
        errors: 0,
        latencySum: 0
    };

    const startTime = performance.now();

    // Spawn concurrent clients
    const clients = [];
    for (let i = 0; i < argv.clients; i++) {
        clients.push(runClient(i, argv.duration * 1000, argv['write-ratio'], stats));
    }

    await Promise.all(clients);

    const timePassedSec = (performance.now() - startTime) / 1000;
    const totalOps = stats.success + stats.errors;

    console.log('--- Benchmark Results ---');
    console.log(`Total Operations: ${totalOps}`);
    console.log(`Successful Ops:   ${stats.success}`);
    console.log(`Failed Ops:       ${stats.errors} (${((stats.errors / totalOps) * 100 || 0).toFixed(2)}%)`);
    console.log(`Reads:            ${stats.reads}`);
    console.log(`Writes:           ${stats.writes}`);
    console.log(`Operations/Sec:   ${(totalOps / timePassedSec).toFixed(2)} ops/s`);
    console.log(`Average Latency:  ${stats.success > 0 ? (stats.latencySum / stats.success).toFixed(2) : 0} ms`);
}

main().catch(console.error);
