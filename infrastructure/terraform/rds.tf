# ─────────────────────────────────────────────────────────────────────────────
# ZenAgent — RDS PostgreSQL instance
#
# Status: STUB — defines a single-AZ PostgreSQL 16 instance with pgvector.
#         TODO comments mark every field that must be confirmed before apply.
#
# What this file provisions:
#   1. DB subnet group  — required by RDS; uses the default VPC subnets
#   2. Security group   — allows inbound 5432 from ECS tasks only
#   3. RDS instance     — PostgreSQL 16, encrypted, automated backups
# ─────────────────────────────────────────────────────────────────────────────

# ── 1. DB Subnet Group ────────────────────────────────────────────────────────
resource "aws_db_subnet_group" "main" {
  name        = "${var.app_name}-${var.environment}"
  description = "Subnet group for ZenAgent RDS (${var.environment})"
  # TODO: Replace with private subnet IDs once a dedicated VPC is provisioned.
  subnet_ids  = data.aws_subnets.default.ids
}

# ── 2. Security Group ─────────────────────────────────────────────────────────
resource "aws_security_group" "rds" {
  name        = "${var.app_name}-rds-${var.environment}"
  description = "Allow PostgreSQL access from ECS API tasks only."
  vpc_id      = data.aws_vpc.default.id

  ingress {
    description     = "PostgreSQL from API tasks"
    from_port       = 5432
    to_port         = 5432
    protocol        = "tcp"
    security_groups = [aws_security_group.api.id]
  }

  egress {
    description = "No outbound from RDS required"
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }
}

# ── 3. RDS PostgreSQL instance ────────────────────────────────────────────────
resource "aws_db_instance" "postgres" {
  identifier        = "${var.app_name}-${var.environment}"
  engine            = "postgres"
  engine_version    = "16"               # TODO: Pin to exact minor version (e.g. "16.2").
  instance_class    = var.db_instance_class
  allocated_storage = var.db_allocated_storage
  storage_type      = "gp3"
  storage_encrypted = true               # Encrypts data at rest with the default KMS key.

  db_name  = var.db_name
  username = var.db_username
  password = var.db_password             # TODO: Rotate via AWS Secrets Manager.

  db_subnet_group_name   = aws_db_subnet_group.main.name
  vpc_security_group_ids = [aws_security_group.rds.id]
  publicly_accessible    = false         # Never expose RDS to the internet.

  # Automated backups: retain 7 days, default maintenance window.
  backup_retention_period = 7            # TODO: Increase to 30 for production compliance.
  backup_window           = "03:00-04:00"
  maintenance_window      = "Mon:04:00-Mon:05:00"

  # Prevent accidental deletion via `terraform destroy`.
  deletion_protection = true             # TODO: Set to false only when decommissioning.

  # Multi-AZ standby for high availability.
  # TODO: Set to true for production once cost is approved.
  multi_az = false

  # Performance Insights (free tier: 7-day retention).
  performance_insights_enabled          = true
  performance_insights_retention_period = 7

  # CloudWatch Logs exports: slow query and error logs.
  enabled_cloudwatch_logs_exports = ["postgresql", "upgrade"]

  # Skip final snapshot on destroy (change to false in production).
  # TODO: Set skip_final_snapshot = false and specify final_snapshot_identifier.
  skip_final_snapshot = true

  tags = {
    Name = "${var.app_name}-postgres-${var.environment}"
  }
}
