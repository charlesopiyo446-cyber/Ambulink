# AMBULINK Infrastructure

Infrastructure as Code and deployment configurations for AMBULINK.

## 🏗️ Structure

```
infrastructure/
├── docker/               # Docker configurations
│   ├── backend/         # Backend Dockerfile
│   ├── mysql/           # MySQL setup
│   ├── redis/           # Redis + Sentinel
│   └── nginx/           # Reverse proxy
├── kubernetes/          # K8s manifests
│   ├── backend/         # Backend deployment
│   ├── mysql/           # MySQL StatefulSet
│   └── redis/           # Redis cluster
├── terraform/           # Infrastructure as Code
│   └── modules/         # Reusable modules
└── monitoring/          # Monitoring stack
    ├── prometheus/      # Metrics
    ├── grafana/         # Dashboards
    └── alertmanager/    # Alerts
```

## 🚀 Quick Start

### Docker Compose (Development)
```bash
cd docker
docker-compose up -d
```

### Kubernetes (Production)
```bash
kubectl apply -f kubernetes/
```

### Terraform (Cloud Infrastructure)
```bash
cd terraform
terraform init
terraform plan
terraform apply
```

## 📊 Monitoring

- Prometheus: Metrics collection
- Grafana: Visualization
- Alertmanager: Alert routing

---

**Status:** Structure Created - Implementation Pending  
**Version:** 2.1.0
