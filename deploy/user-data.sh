#!/bin/bash
# EC2 User Data: pulls the registration app from GitHub and runs it as a systemd service.
# Paste this whole file into the Launch Template's "User data" field.

# --- EDIT THIS LINE with your own GitHub repo URL before launching ---
GITHUB_REPO="https://github.com/Abubakrmuh/Registration-aws-ALB-ASG.git"
APP_DIR="/opt/registration-app"

# Install Node.js 20 and git
dnf update -y
dnf install -y git
curl -fsSL https://rpm.nodesource.com/setup_20.x | bash -
dnf install -y nodejs

# Clone the app fresh (each new ASG-launched instance gets the latest pushed code)
rm -rf "$APP_DIR"
git clone "$GITHUB_REPO" "$APP_DIR"
cd "$APP_DIR"
npm install --production

# Install and start as a systemd service so it survives reboots and restarts on crash
cat <<'EOF' > /etc/systemd/system/registration.service
[Unit]
Description=Sticky Session Registration Demo
After=network.target

[Service]
Environment=PORT=80
WorkingDirectory=/opt/registration-app
ExecStart=/usr/bin/node /opt/registration-app/server.js
Restart=always
RestartSec=5
User=root

[Install]
WantedBy=multi-user.target
EOF

systemctl daemon-reload
systemctl enable registration.service
systemctl start registration.service
