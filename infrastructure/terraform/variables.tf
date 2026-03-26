# ─────────────────────────────────────────────────────────────────────────────
# ZenAgent — Terraform variable definitions
#
# Provide values via:
#   - terraform.tfvars (git-ignored, for local use)
#   - TF_VAR_* environment variables in CI
#   - -var flags on the CLI
# ─────────────────────────────────────────────────────────────────────────────

variable "aws_region" {
  description = "AWS region where all resources are deployed."
  type        = string
  default     = "us-east-1"
}

variable "environment" {
  description = "Deployment environment identifier (e.g. 'staging', 'production')."
  type        = string
  default     = "production"

  validation {
    condition     = contains(["staging", "production"], var.environment)
    error_message = "environment must be 'staging' or 'production'."
  }
}

variable "app_name" {
  description = "Application name used as a prefix/suffix for resource naming."
  type        = string
  default     = "zenagent"
}

# ── ECS ───────────────────────────────────────────────────────────────────────

variable "api_image" {
  description = "Fully-qualified Docker image URI for the API service (e.g. 012345.dkr.ecr.us-east-1.amazonaws.com/zenagent-api:v1.0.0)."
  type        = string
  # TODO: Set this in CI via TF_VAR_api_image or a .tfvars file.
}

variable "web_image" {
  description = "Fully-qualified Docker image URI for the Web service."
  type        = string
  # TODO: Set this in CI via TF_VAR_web_image or a .tfvars file.
}

variable "api_cpu" {
  description = "CPU units for the API ECS task (1 vCPU = 1024 units)."
  type        = number
  default     = 512
}

variable "api_memory" {
  description = "Memory (MiB) for the API ECS task."
  type        = number
  default     = 1024
}

variable "api_desired_count" {
  description = "Number of API task replicas to run in steady state."
  type        = number
  default     = 2
}

# ── RDS ───────────────────────────────────────────────────────────────────────

variable "db_instance_class" {
  description = "RDS instance type."
  type        = string
  default     = "db.t3.medium"
}

variable "db_name" {
  description = "Name of the PostgreSQL database to create."
  type        = string
  default     = "zenagent"
}

variable "db_username" {
  description = "Master username for the RDS instance."
  type        = string
  default     = "zenagent"
}

variable "db_password" {
  description = "Master password for the RDS instance. Store in AWS Secrets Manager; pass via TF_VAR_db_password."
  type        = string
  sensitive   = true
  # TODO: In production use aws_secretsmanager_secret_version to pull this
  #       from Secrets Manager rather than passing it as a plain variable.
}

variable "db_allocated_storage" {
  description = "Initial storage allocation in GiB for the RDS instance."
  type        = number
  default     = 20
}

# ── ElastiCache Redis ─────────────────────────────────────────────────────────

variable "redis_node_type" {
  description = "ElastiCache Redis node type."
  type        = string
  default     = "cache.t3.micro"
}

variable "redis_num_cache_nodes" {
  description = "Number of Redis cache nodes (1 for single-node; use a replication group for HA)."
  type        = number
  default     = 1
}
