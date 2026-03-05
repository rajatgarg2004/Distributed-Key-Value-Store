#!/bin/bash

mkdir -p data1 data2 data3

NODE_ID=node1 PORT=3001 PEERS=localhost:3002,localhost:3003 LOG_FILE=./data1/raft.log node src/index.js > data1/node1.log 2>&1 &
NODE1_PID=$!

NODE_ID=node2 PORT=3002 PEERS=localhost:3001,localhost:3003 LOG_FILE=./data2/raft.log node src/index.js > data2/node2.log 2>&1 &
NODE2_PID=$!

NODE_ID=node3 PORT=3003 PEERS=localhost:3001,localhost:3002 LOG_FILE=./data3/raft.log node src/index.js > data3/node3.log 2>&1 &
NODE3_PID=$!

echo "Started cluster with PIDs: $NODE1_PID $NODE2_PID $NODE3_PID"
echo $NODE1_PID > .pid1
echo $NODE2_PID > .pid2
echo $NODE3_PID > .pid3

wait
