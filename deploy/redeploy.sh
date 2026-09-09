#!/bin/bash
# Run this ON an already-running EC2 instance (via Instance Connect) to pull
# the latest code you've pushed to GitHub, without waiting for a new launch.
cd /opt/registration-app
git pull
npm install --production
sudo systemctl restart registration.service
echo "Redeployed. Service status:"
sudo systemctl status registration.service --no-pager
