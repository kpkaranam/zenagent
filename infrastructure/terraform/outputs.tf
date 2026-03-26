# ─────────────────────────────────────────────────────────────────────────────
# ZenAgent — Terraform outputs
#
# These values are surfaced after `terraform apply` and can be consumed by:
#   - CI/CD pipelines (terraform output -raw <name>)
#   - Other Terraform modules (terraform_remote_state data source)
#   - Manual configuration of application secrets
# ─────────────────────────────────────────────────────────────────────────────

# ── ECS ───────────────────────────────────────────────────────────────────────

output "ecs_cluster_name" {
  description = "Name of the ECS cluster."
  value       = aws_ecs_cluster.main.name
}

output "ecs_cluster_arn" {
  description = "ARN of the ECS cluster."
  value       = aws_ecs_cluster.main.arn
}

output "ecs_service_name" {
  description = "Name of the ECS service (API)."
  value       = aws_ecs_service.api.name
}

output "ecs_task_definition_arn" {
  description = "ARN of the latest registered ECS task definition."
  value       = aws_ecs_task_definition.api.arn
}

output "ecs_task_execution_role_arn" {
  description = "ARN of the ECS task execution IAM role."
  value       = aws_iam_role.ecs_task_execution.arn
}

output "ecs_task_role_arn" {
  description = "ARN of the ECS task IAM role (runtime permissions)."
  value       = aws_iam_role.ecs_task.arn
}

# ── RDS ───────────────────────────────────────────────────────────────────────

output "rds_endpoint" {
  description = "RDS PostgreSQL connection endpoint (host:port)."
  value       = aws_db_instance.postgres.endpoint
  # Not sensitive by itself, but combine with username/password carefully.
}

output "rds_database_name" {
  description = "Name of the PostgreSQL database."
  value       = aws_db_instance.postgres.db_name
}

# ── ElastiCache Redis ─────────────────────────────────────────────────────────

output "redis_endpoint" {
  description = "ElastiCache Redis primary endpoint address."
  value       = aws_elasticache_cluster.redis.cache_nodes[0].address
}

output "redis_port" {
  description = "ElastiCache Redis port."
  value       = aws_elasticache_cluster.redis.cache_nodes[0].port
}

# ── Networking ────────────────────────────────────────────────────────────────

output "vpc_id" {
  description = "ID of the VPC used for this deployment."
  value       = data.aws_vpc.default.id
}

output "subnet_ids" {
  description = "Subnet IDs available in the VPC."
  value       = data.aws_subnets.default.ids
}
