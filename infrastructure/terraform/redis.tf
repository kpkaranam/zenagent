# ─────────────────────────────────────────────────────────────────────────────
# ZenAgent — ElastiCache Redis cluster
#
# Status: STUB — single-node Redis 7 cluster using the default VPC.
#         TODO comments mark every field that must be confirmed before apply.
#
# What this file provisions:
#   1. ElastiCache subnet group — required by ElastiCache
#   2. Security group          — allows inbound 6379 from ECS tasks only
#   3. ElastiCache cluster     — Redis 7, encryption in-transit and at-rest
# ─────────────────────────────────────────────────────────────────────────────

# ── 1. ElastiCache Subnet Group ───────────────────────────────────────────────
resource "aws_elasticache_subnet_group" "main" {
  name        = "${var.app_name}-${var.environment}"
  description = "Subnet group for ZenAgent ElastiCache Redis (${var.environment})"
  # TODO: Replace with private subnet IDs once a dedicated VPC is provisioned.
  subnet_ids  = data.aws_subnets.default.ids
}

# ── 2. Security Group ─────────────────────────────────────────────────────────
resource "aws_security_group" "redis" {
  name        = "${var.app_name}-redis-${var.environment}"
  description = "Allow Redis access from ECS API tasks only."
  vpc_id      = data.aws_vpc.default.id

  ingress {
    description     = "Redis from API tasks"
    from_port       = 6379
    to_port         = 6379
    protocol        = "tcp"
    security_groups = [aws_security_group.api.id]
  }

  egress {
    description = "No outbound from Redis required"
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }
}

# ── 3. ElastiCache Cluster ────────────────────────────────────────────────────
resource "aws_elasticache_cluster" "redis" {
  cluster_id           = "${var.app_name}-${var.environment}"
  engine               = "redis"
  # Pin to a specific minor version for reproducibility.
  # TODO: Update to the latest supported Redis 7 minor version.
  engine_version       = "7.1"
  node_type            = var.redis_node_type
  num_cache_nodes      = var.redis_num_cache_nodes
  parameter_group_name = "default.redis7"
  port                 = 6379

  subnet_group_name    = aws_elasticache_subnet_group.main.name
  security_group_ids   = [aws_security_group.redis.id]

  # Encryption at rest and in transit.
  # TODO: For in-transit encryption the client must use the rediss:// scheme.
  at_rest_encryption_enabled = true
  transit_encryption_enabled = true

  # Automatic failover requires a replication group (not a standalone cluster).
  # TODO: Replace aws_elasticache_cluster with aws_elasticache_replication_group
  #       for production HA with automatic failover.

  # Daily maintenance window.
  maintenance_window = "tue:05:00-tue:06:00"

  # Snapshot retention: 0 = disabled for single-node. Enable for production.
  # TODO: Set snapshot_retention_limit > 0 and configure snapshot_window.
  snapshot_retention_limit = 0

  apply_immediately = false   # Defer non-critical changes to the maintenance window.

  tags = {
    Name = "${var.app_name}-redis-${var.environment}"
  }
}
