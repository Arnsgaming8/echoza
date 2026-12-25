#!/bin/bash
set -e
mkdir -p /home/ubuntu/backups
tar czf /home/ubuntu/backups/uploads-$(date +%Y%m%d).tar.gz -C /home/ubuntu/echoza uploads
find /home/ubuntu/backups -name "uploads-*.tar.gz" -mtime +7 -delete
