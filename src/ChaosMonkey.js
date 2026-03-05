const config = require('./config');

class ChaosMonkey {
    constructor() {
        this.simulateDelay = process.env.SIMULATE_DELAY === 'true';
        this.delayProbability = parseFloat(process.env.DELAY_PROBABILITY || '0.3');
        this.minDelayMs = parseInt(process.env.MIN_DELAY_MS || '100', 10);
        this.maxDelayMs = parseInt(process.env.MAX_DELAY_MS || '1000', 10);

        this.simulateCrash = process.env.SIMULATE_CRASH === 'true';
        this.crashIntervalMs = parseInt(process.env.CRASH_INTERVAL_MS || '30000', 10); // Check every 30s
        this.crashProbability = parseFloat(process.env.CRASH_PROBABILITY || '0.1');

        if (this.simulateCrash) {
            this.startCrashTimer();
        }

        if (this.simulateDelay || this.simulateCrash) {
            console.log(`[CHAOS MONKEY] Node ${config.NODE_ID} activated. Delays: ${this.simulateDelay}, Crashes: ${this.simulateCrash}`);
        }
    }

    // Express middleware to intercept incoming requests
    expressMiddleware() {
        return async (req, res, next) => {
            if (this.simulateDelay && Math.random() < this.delayProbability) {
                const delay = Math.floor(Math.random() * (this.maxDelayMs - this.minDelayMs + 1)) + this.minDelayMs;
                console.log(`[CHAOS MONKEY] Injecting ${delay}ms delay for ${req.method} ${req.url}`);
                await new Promise(resolve => setTimeout(resolve, delay));
            }
            next();
        };
    }

    startCrashTimer() {
        setInterval(() => {
            if (Math.random() < this.crashProbability) {
                console.error(`[CHAOS MONKEY] 💀 CRASHING NODE ${config.NODE_ID} 💀`);
                process.exit(1); // Hard crash
            }
        }, this.crashIntervalMs);
    }
}

module.exports = new ChaosMonkey();
