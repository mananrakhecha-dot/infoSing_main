module.exports = {
  apps: [
    {
      name: 'infosign-backend',
      script: 'dist/index.js',
      cwd: __dirname,

      // Automatically restart if the process crashes
      autorestart: true,

      // Wait 3 seconds before restarting after a crash (avoids rapid crash loops)
      restart_delay: 3000,

      // If it crashes more than 10 times in 60 seconds, stop trying (something is seriously wrong)
      max_restarts: 10,
      min_uptime: '60s',

      // Load .env file from the same directory
      env_file: '.env',

      // Log files — PM2 writes stdout and stderr here so you can check what happened after a crash
      out_file: 'logs/out.log',
      error_file: 'logs/error.log',
      merge_logs: true,
      log_date_format: 'YYYY-MM-DD HH:mm:ss',

      // Watch and restart when source files change (turn off in production)
      watch: false,
    },
  ],
};
