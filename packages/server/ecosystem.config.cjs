// PM2 process definition for the BioCell API server (serves the SPA + API on :3000).
// Run from this directory so dotenv (.env) and the relative STATIC_DIR resolve correctly:
//   pm2 start ecosystem.config.cjs   (then `pm2 save` to persist across reboots)
module.exports = {
  apps: [
    {
      name: 'biocell',
      script: 'src/server.ts',
      interpreter: 'node',
      interpreter_args: '--import tsx',
      cwd: __dirname,
      env: { NODE_ENV: 'production' },
      autorestart: true,
      max_restarts: 10,
      // Restart if it ever balloons (tfjs tensor leak guard); structured logs already go to stdout/stderr.
      max_memory_restart: '1500M',
    },
  ],
};
