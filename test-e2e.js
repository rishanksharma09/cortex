import crypto from 'crypto';

// The secret from your github-service .env file
const WEBHOOK_SECRET = 'your_super_secret_webhook_string';
const GITHUB_SERVICE_URL = 'http://localhost:8001/api/v1/webhooks/github';

const payload = {
  action: "opened",
  pull_request: {
    number: 42,
    head: { sha: "a1b2c3d4e5f6g7h8i9j0" },
  },
  repository: {
    id: 999999,
    full_name: "rishanksharma09/cortex",
  },
  installation: {
    id: 123456,
  }
};

const rawBody = JSON.stringify(payload);

// Calculate the correct GitHub signature
const hmac = crypto.createHmac('sha256', WEBHOOK_SECRET);
hmac.update(rawBody);
const signature = `sha256=${hmac.digest('hex')}`;

console.log("Sending mock webhook to GitHub Service...");

fetch(GITHUB_SERVICE_URL, {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'x-github-event': 'pull_request',
    'x-hub-signature-256': signature
  },
  body: rawBody
})
.then(res => res.json())
.then(data => console.log("GitHub Service Response:", data))
.catch(err => console.error("Error:", err));
