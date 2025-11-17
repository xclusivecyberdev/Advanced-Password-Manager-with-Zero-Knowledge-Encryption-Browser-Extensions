# ZeroVault Deployment Guide

## Overview

This guide covers deploying ZeroVault in various environments, from local development to production cloud deployment.

## Prerequisites

- Docker & Docker Compose (recommended)
- OR Node.js 20+, PostgreSQL 14+, Redis 7+
- Domain name with SSL certificate (production)
- SMTP server for email notifications
- (Optional) Twilio account for SMS MFA
- (Optional) HaveIBeenPwned API key for breach monitoring

## Quick Start with Docker

### 1. Clone Repository

```bash
git clone https://github.com/yourusername/zerovault.git
cd zerovault
```

### 2. Configure Environment

```bash
cp .env.example .env
# Edit .env with your configuration
nano .env
```

**Important**: Change these values:
- `DB_PASSWORD`: Strong database password
- `REDIS_PASSWORD`: Strong Redis password
- `JWT_SECRET`: Long random string (64+ chars)
- `SESSION_SECRET`: Different long random string (64+ chars)

### 3. Start Services

```bash
# Start all services
docker-compose up -d

# View logs
docker-compose logs -f

# Check status
docker-compose ps
```

### 4. Initialize Database

```bash
# Database schema is auto-initialized via init.sql
# Verify it's working:
docker-compose exec postgres psql -U zerovault -d zerovault -c "\dt"
```

### 5. Access Application

- **Frontend**: http://localhost:3000
- **Backend API**: http://localhost:5000
- **API Health**: http://localhost:5000/health

## Manual Installation

### Backend Setup

```bash
cd backend

# Install dependencies
npm install

# Configure environment
cp .env.example .env
nano .env

# Initialize database
psql -U postgres -f src/models/database.sql

# Start development server
npm run dev

# OR build and start production
npm run build
npm start
```

### Frontend Setup

```bash
cd frontend

# Install dependencies
npm install

# Configure environment
echo "REACT_APP_API_URL=http://localhost:5000/api" > .env

# Start development server
npm start

# OR build for production
npm run build
# Serve the build folder with nginx or any static server
```

### Browser Extension Setup

```bash
cd extensions

# Install dependencies
npm install

# Build Chrome extension
npm run build:chrome

# Load in Chrome:
# 1. Open chrome://extensions/
# 2. Enable "Developer mode"
# 3. Click "Load unpacked"
# 4. Select extensions/chrome/dist folder

# Build Firefox extension
npm run build:firefox
```

## Production Deployment

### Security Checklist

Before deploying to production:

- [ ] Change all default passwords and secrets
- [ ] Enable HTTPS with valid SSL certificate
- [ ] Configure firewall rules (only 80/443 exposed)
- [ ] Set up automated backups
- [ ] Configure log aggregation
- [ ] Enable monitoring and alerting
- [ ] Review CORS allowed origins
- [ ] Set up rate limiting
- [ ] Configure security headers
- [ ] Enable database encryption at rest
- [ ] Set up Redis password authentication
- [ ] Disable debug/development features
- [ ] Review CSP policies
- [ ] Set up DDoS protection (CloudFlare, etc.)
- [ ] Configure session timeout
- [ ] Set up vulnerability scanning

### Environment Variables

**Critical Security Variables**:
```bash
# MUST be changed in production
JWT_SECRET=your-very-long-random-string-here-minimum-64-characters
SESSION_SECRET=different-very-long-random-string-here-minimum-64-characters
DB_PASSWORD=strong-database-password-here
REDIS_PASSWORD=strong-redis-password-here

# Environment
NODE_ENV=production

# URLs
API_URL=https://api.yourdomain.com
FRONTEND_URL=https://app.yourdomain.com

# Email (required for MFA and alerts)
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=your-email@gmail.com
SMTP_PASSWORD=your-app-specific-password
EMAIL_FROM=noreply@yourdomain.com

# Optional: SMS MFA
TWILIO_ACCOUNT_SID=your-twilio-sid
TWILIO_AUTH_TOKEN=your-twilio-token
TWILIO_PHONE_NUMBER=+1234567890

# Optional: Breach monitoring
HIBP_API_KEY=your-hibp-api-key
```

### SSL/TLS Configuration

**Using Let's Encrypt**:

```bash
# Install certbot
sudo apt-get install certbot

# Obtain certificate
sudo certbot certonly --standalone -d api.yourdomain.com -d app.yourdomain.com

# Certificates will be in:
# /etc/letsencrypt/live/yourdomain.com/fullchain.pem
# /etc/letsencrypt/live/yourdomain.com/privkey.pem

# Copy to docker volumes
cp /etc/letsencrypt/live/yourdomain.com/*.pem ./docker/nginx/ssl/

# Set up auto-renewal
sudo certbot renew --dry-run
```

**Nginx TLS Configuration**:

```nginx
server {
    listen 443 ssl http2;
    server_name api.yourdomain.com;

    ssl_certificate /etc/nginx/ssl/fullchain.pem;
    ssl_certificate_key /etc/nginx/ssl/privkey.pem;

    # Modern TLS configuration
    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_ciphers 'ECDHE-ECDSA-AES128-GCM-SHA256:ECDHE-RSA-AES128-GCM-SHA256:ECDHE-ECDSA-AES256-GCM-SHA384:ECDHE-RSA-AES256-GCM-SHA384';
    ssl_prefer_server_ciphers on;
    ssl_session_cache shared:SSL:10m;
    ssl_session_timeout 10m;

    # HSTS
    add_header Strict-Transport-Security "max-age=31536000; includeSubDomains; preload" always;

    location / {
        proxy_pass http://backend:5000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
    }
}
```

### Database Backup

**Automated Backup Script**:

```bash
#!/bin/bash
# backup.sh

BACKUP_DIR="/var/backups/zerovault"
TIMESTAMP=$(date +%Y%m%d_%H%M%S)
DB_NAME="zerovault"

# Create backup directory
mkdir -p $BACKUP_DIR

# Backup database
docker-compose exec -T postgres pg_dump -U zerovault $DB_NAME | gzip > "$BACKUP_DIR/db_backup_$TIMESTAMP.sql.gz"

# Keep only last 30 days
find $BACKUP_DIR -name "db_backup_*.sql.gz" -mtime +30 -delete

echo "Backup completed: db_backup_$TIMESTAMP.sql.gz"
```

**Schedule with cron**:
```bash
# Run daily at 2 AM
0 2 * * * /path/to/backup.sh >> /var/log/zerovault_backup.log 2>&1
```

### Monitoring

**Health Check Endpoints**:
- `/health` - Overall system health
- `/api/health` - API health with database status

**Recommended Monitoring**:
- Uptime monitoring (UptimeRobot, Pingdom)
- Log aggregation (ELK stack, Splunk)
- Error tracking (Sentry)
- Performance monitoring (New Relic, DataDog)
- Database metrics (connection pool, query performance)
- Redis metrics (memory usage, hit rate)

**Key Metrics to Monitor**:
- Response time (p50, p95, p99)
- Error rate
- Request rate
- Database connection pool
- Memory usage
- CPU usage
- Disk space
- Failed login attempts
- API rate limit hits

### Scaling

**Horizontal Scaling**:

```yaml
# docker-compose.prod.yml
services:
  backend:
    deploy:
      replicas: 3
      resources:
        limits:
          cpus: '1'
          memory: 1G

  nginx:
    deploy:
      replicas: 2
```

**Load Balancing**:
- Use nginx upstream for multiple backend instances
- Redis for shared session storage
- PostgreSQL read replicas for read-heavy workloads
- CDN for frontend static assets

### Cloud Deployment

#### AWS

**Services Needed**:
- ECS/EKS for containers
- RDS for PostgreSQL
- ElastiCache for Redis
- ALB for load balancing
- Route53 for DNS
- ACM for SSL certificates
- S3 for backups
- CloudWatch for monitoring

**Example Terraform**:
```hcl
resource "aws_ecs_cluster" "zerovault" {
  name = "zerovault-cluster"
}

resource "aws_db_instance" "zerovault" {
  identifier           = "zerovault-db"
  engine              = "postgres"
  engine_version      = "15.3"
  instance_class      = "db.t3.medium"
  allocated_storage   = 100
  storage_encrypted   = true

  username = "zerovault"
  password = var.db_password

  backup_retention_period = 30
  backup_window          = "03:00-04:00"
  maintenance_window     = "sun:04:00-sun:05:00"
}
```

#### DigitalOcean

**Droplet Setup**:
```bash
# Create Droplet (Ubuntu 22.04)
# 2GB RAM minimum, 4GB recommended

# Install Docker
curl -fsSL https://get.docker.com -o get-docker.sh
sh get-docker.sh

# Install Docker Compose
sudo curl -L "https://github.com/docker/compose/releases/latest/download/docker-compose-$(uname -s)-$(uname -m)" -o /usr/local/bin/docker-compose
sudo chmod +x /usr/local/bin/docker-compose

# Deploy application
git clone https://github.com/yourusername/zerovault.git
cd zerovault
docker-compose up -d
```

#### Kubernetes

**Kubernetes Deployment**:
```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: zerovault-backend
spec:
  replicas: 3
  selector:
    matchLabels:
      app: zerovault-backend
  template:
    metadata:
      labels:
        app: zerovault-backend
    spec:
      containers:
      - name: backend
        image: zerovault/backend:latest
        ports:
        - containerPort: 5000
        env:
        - name: DB_HOST
          valueFrom:
            secretKeyRef:
              name: zerovault-secrets
              key: db-host
        resources:
          limits:
            memory: "1Gi"
            cpu: "1000m"
          requests:
            memory: "512Mi"
            cpu: "500m"
```

## Troubleshooting

### Database Connection Issues

```bash
# Check if PostgreSQL is running
docker-compose ps postgres

# View PostgreSQL logs
docker-compose logs postgres

# Test connection
docker-compose exec postgres psql -U zerovault -d zerovault -c "SELECT 1"

# Check firewall
sudo ufw status
```

### Redis Connection Issues

```bash
# Check if Redis is running
docker-compose ps redis

# Test connection
docker-compose exec redis redis-cli -a your-password ping

# View Redis logs
docker-compose logs redis
```

### Backend Not Starting

```bash
# View backend logs
docker-compose logs backend

# Check environment variables
docker-compose exec backend env | grep DB_

# Manual database test
docker-compose exec backend node -e "require('./dist/models/db').checkConnection().then(console.log)"
```

### High Memory Usage

```bash
# Check container stats
docker stats

# Restart services
docker-compose restart

# Adjust memory limits in docker-compose.yml
```

## Maintenance

### Database Migrations

```bash
# Create migration
cd backend
npx node-pg-migrate create migration-name

# Run migrations
npx node-pg-migrate up

# Rollback
npx node-pg-migrate down
```

### Log Rotation

```bash
# Configure logrotate
sudo nano /etc/logrotate.d/zerovault

/var/log/zerovault/*.log {
    daily
    missingok
    rotate 30
    compress
    delaycompress
    notifempty
    create 0640 zerovault zerovault
    sharedscripts
    postrotate
        docker-compose restart backend
    endscript
}
```

### Updates

```bash
# Backup before updating
./backup.sh

# Pull latest code
git pull

# Rebuild containers
docker-compose build

# Restart with zero downtime
docker-compose up -d --no-deps --build backend frontend

# Run migrations if needed
docker-compose exec backend npm run migrate
```

## Security Hardening

### Firewall Configuration

```bash
# Allow only necessary ports
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow 22/tcp    # SSH
sudo ufw allow 80/tcp    # HTTP
sudo ufw allow 443/tcp   # HTTPS
sudo ufw enable
```

### Fail2Ban

```bash
# Install
sudo apt-get install fail2ban

# Configure for ZeroVault
sudo nano /etc/fail2ban/jail.local

[zerovault]
enabled = true
port = http,https
filter = zerovault
logpath = /var/log/zerovault/access.log
maxretry = 5
bantime = 3600
```

### Regular Security Updates

```bash
# System updates
sudo apt-get update
sudo apt-get upgrade

# Docker image updates
docker-compose pull
docker-compose up -d

# Node.js dependency updates
cd backend && npm audit fix
cd frontend && npm audit fix
```

## Support

For deployment issues:
- Documentation: https://docs.zerovault.com
- GitHub Issues: https://github.com/yourusername/zerovault/issues
- Email: support@zerovault.com
