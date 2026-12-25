const fs = require("fs");
const path = require("path");

function loadDotenv() {
  const envPath = path.join(__dirname, ".env");
  if (!fs.existsSync(envPath)) return {};
  const lines = fs.readFileSync(envPath, "utf-8").split("\n").filter(Boolean);
  const env = {};
  for (const line of lines) {
    const idx = line.indexOf("=");
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim();
    let val = line.slice(idx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    env[key] = val;
  }
  return env;
}

module.exports = {
  apps: [{
    name: "echoza",
    script: "dist/index.js",
    cwd: __dirname,
    env: {
      ...loadDotenv(),
      NODE_ENV: "production",
    },
    max_memory_restart: "400M",
    restart_delay: 3000,
    autorestart: true,
    kill_timeout: 5000,
  }],
};
