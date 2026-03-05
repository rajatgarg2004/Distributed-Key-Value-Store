# Raft-Based Distributed Key-Value Store (Node.js)

A highly available, fault-tolerant Distributed Key-Value Store built from scratch in Node.js. This system implements the **Raft Consensus Algorithm** to ensure that data remains consistent and accessible across multiple servers, even in the event of hardware crashes or network delays.

## Features

- **Leader Election:** Nodes dynamically vote and elect leaders. If a leader crashes, a new leader is seamlessly elected.
- **Log Replication:** Writes are sent to the leader, durably appended to a persistent disk log, and replicated to a majority of follower nodes before being committed.
- **Crash Recovery:** Nodes persist their states and logs using the file system. Restarted nodes automatically fetch missing logs from the current leader to sync up.
- **Failover Routing:** An included CLI that automatically detects if it is talking to a follower and follows standard HTTP 307 redirects to immediately route requests to the active leader.
- **Chaos & Resilience Testing:** Includes a built-in `ChaosMonkey` middleware to inject artificial network latency and simulate random hard crashes, proving the resilience of the cluster under extreme duress.
- **Performance Benchmarking:** A custom, highly concurrent load-testing tool (`benchmark.js`) to measure Operations Per Second (OPS) and Average Latency.

---

## Getting Started

### Prerequisites
- Node.js (v18+ recommended)
- Docker Desktop (Optional but recommended)

### Installation
Clone the repository and install dependencies:
```bash
git clone https://github.com/rajatgarg2004/Distributed-Key-Value-Store.git
cd Distributed-Key-Value-Store
npm install
```

---

## Running the Cluster

You can run the 3-node cluster either locally as background Node.js processes, or containerized via Docker.

### Option 1: Running Locally (Bash)
Use the included startup script to spin up 3 nodes locally. (They will create `data1/`, `data2/`, and `data3/` directories to store their persistent `raft.log` files).

```bash
# Ensure script is executable
chmod +x start_cluster.sh

# Start the cluster in the background
./start_cluster.sh
```

### Option 2: Running with Docker Compose
If you prefer isolated containers and automatic volume mounts:

```bash
docker compose build
docker compose up -d
```
You can view the real-time logs of the cluster elections via:
```bash
docker compose logs -f
```

---

## Interacting with the Store (CLI)

The project includes a command-line interface `cli.js` to easily interact with the cluster. By default, it knows the URLs of the 3 local nodes.

**1. Check Cluster Status:**
See who the current leader is, what term they are on, and their commit indexes.
```bash
node cli.js status
```

**2. Set a Key-Value Pair:**
```bash
node cli.js set my_key "hello distributed world"
```
*(Note: If the node the CLI contacts is not the leader, it will automatically follow the HTTP `307 Redirect` to the correct leader and save the data without you noticing.)*

**3. Get a Value:**
```bash
node cli.js get my_key
```

---

## Benchmarking & Chaos Testing

### Run a Load Test
See how many Operations Per Second (OPS) the cluster can handle on your machine.
* `clients`: Number of concurrent connections
* `duration`: Test length in seconds
* `write-ratio`: 0 to 1 scaling of writes vs reads (e.g., `0.2` = 20% Writes, 80% Reads).

```bash
node cli.js set initial_key prep
node benchmark.js --clients 10 --duration 10 --write-ratio 0.2
```

### Enable ChaosMonkey (Network Delays)
To prove the algorithm's resilience, you can inject artificial network delays. Stop your cluster, and restart it with the delay environment variables:

**(Local Example)**
```bash
# Kill existing cluster jobs
kill -9 $(cat .pid1) $(cat .pid2) $(cat .pid3)
rm .pid*

# Start with 40% chance of random 20ms-150ms HTTP delays
SIMULATE_DELAY=true MIN_DELAY_MS=20 MAX_DELAY_MS=150 DELAY_PROBABILITY=0.4 ./start_cluster.sh &
```
Run `benchmark.js` again and observe how the latency spikes but **data consistency never breaks**.

### Enable ChaosMonkey (Random Hard Crashes)
To test crash recovery, you can tell nodes to randomly kill their own processes.

```bash
SIMULATE_CRASH=true CRASH_INTERVAL_MS=3000 CRASH_PROBABILITY=0.2 ./start_cluster.sh &
```

While running a benchmark or calling `node cli.js status`, you will observe nodes dying. As long as **2 out of the 3 nodes** exist, the cluster immediately elects a new leader and continues serving requests. Once the crashed node restarts, it perfectly catches back up.
