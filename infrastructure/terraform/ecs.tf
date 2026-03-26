# ─────────────────────────────────────────────────────────────────────────────
# ZenAgent — ECS cluster, service, and task definition
#
# Status: STUB — all resources are defined with minimal required arguments.
#         TODO comments mark every field that must be filled in before apply.
#
# What this file provisions:
#   1. ECS Cluster       — logical grouping for tasks running on Fargate
#   2. IAM roles         — task execution role (pull image, write logs)
#                          task role (runtime AWS SDK calls)
#   3. CloudWatch log group — container log destination
#   4. ECS Task Definition — CPU/memory envelope + container spec
#   5. ECS Service        — desired task count + rolling update config
# ─────────────────────────────────────────────────────────────────────────────

# ── 1. ECS Cluster ───────────────────────────────────────────────────────────
resource "aws_ecs_cluster" "main" {
  name = "${var.app_name}-${var.environment}"

  # Container Insights provides per-task CPU/memory metrics in CloudWatch.
  # TODO: Evaluate cost before enabling in production (billed per metric).
  setting {
    name  = "containerInsights"
    value = "enabled"
  }
}

# ── 2. IAM: Task Execution Role ───────────────────────────────────────────────
# The execution role is assumed by the ECS agent to:
#   - Pull the Docker image from ECR
#   - Write container logs to CloudWatch Logs
#   - Fetch secrets from Secrets Manager / Parameter Store
resource "aws_iam_role" "ecs_task_execution" {
  name = "${var.app_name}-${var.environment}-ecs-execution"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Service = "ecs-tasks.amazonaws.com" }
      Action    = "sts:AssumeRole"
    }]
  })
}

resource "aws_iam_role_policy_attachment" "ecs_execution_managed" {
  role       = aws_iam_role.ecs_task_execution.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AmazonECSTaskExecutionRolePolicy"
}

# Optional: grant access to Secrets Manager so the task can fetch secrets at launch.
# TODO: Uncomment and scope the resource ARN to the specific secrets.
# resource "aws_iam_role_policy" "ecs_secrets" {
#   name = "ecs-secrets-access"
#   role = aws_iam_role.ecs_task_execution.id
#   policy = jsonencode({
#     Version = "2012-10-17"
#     Statement = [{
#       Effect   = "Allow"
#       Action   = ["secretsmanager:GetSecretValue"]
#       Resource = "arn:aws:secretsmanager:${var.aws_region}:*:secret:zenagent/*"
#     }]
#   })
# }

# ── 3. IAM: Task Role ─────────────────────────────────────────────────────────
# The task role is assumed by the application itself to call AWS APIs at runtime.
# TODO: Add inline policies for any AWS services the API needs (e.g. S3, SES).
resource "aws_iam_role" "ecs_task" {
  name = "${var.app_name}-${var.environment}-ecs-task"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Service = "ecs-tasks.amazonaws.com" }
      Action    = "sts:AssumeRole"
    }]
  })
}

# ── 4. CloudWatch Log Group ───────────────────────────────────────────────────
resource "aws_cloudwatch_log_group" "api" {
  name              = "/ecs/${var.app_name}-${var.environment}/api"
  retention_in_days = 30   # TODO: Adjust retention per compliance requirements.
}

# ── 5. ECS Task Definition ────────────────────────────────────────────────────
resource "aws_ecs_task_definition" "api" {
  family                   = "${var.app_name}-api-${var.environment}"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = var.api_cpu
  memory                   = var.api_memory
  execution_role_arn       = aws_iam_role.ecs_task_execution.arn
  task_role_arn            = aws_iam_role.ecs_task.arn

  container_definitions = jsonencode([
    {
      name      = "api"
      image     = var.api_image    # TODO: Pass the versioned ECR image URI.
      essential = true

      portMappings = [{
        containerPort = 3001
        protocol      = "tcp"
      }]

      environment = [
        # TODO: Replace placeholder values with Parameter Store references or
        #       Secrets Manager ARNs (use `secrets` field instead of `environment`
        #       for sensitive values).
        { name = "NODE_ENV", value = var.environment },
        { name = "PORT",     value = "3001" }
      ]

      # secrets = [
      #   { name = "DATABASE_URL", valueFrom = "arn:aws:secretsmanager:...:secret:zenagent/db-url" },
      #   { name = "CLERK_SECRET_KEY", valueFrom = "arn:aws:secretsmanager:...:secret:zenagent/clerk-key" }
      # ]

      logConfiguration = {
        logDriver = "awslogs"
        options = {
          "awslogs-group"         = aws_cloudwatch_log_group.api.name
          "awslogs-region"        = var.aws_region
          "awslogs-stream-prefix" = "api"
        }
      }

      healthCheck = {
        # TODO: Align this with the actual health endpoint.
        command     = ["CMD-SHELL", "wget -qO- http://localhost:3001/v1/health || exit 1"]
        interval    = 30
        timeout     = 5
        retries     = 3
        startPeriod = 15
      }
    }
  ])
}

# ── 6. ECS Service ────────────────────────────────────────────────────────────
resource "aws_ecs_service" "api" {
  name            = "${var.app_name}-api-${var.environment}"
  cluster         = aws_ecs_cluster.main.id
  task_definition = aws_ecs_task_definition.api.arn
  desired_count   = var.api_desired_count
  launch_type     = "FARGATE"

  # Rolling update: keep at least 100 % healthy during a deploy (2 tasks min).
  deployment_minimum_healthy_percent = 100
  deployment_maximum_percent         = 200

  network_configuration {
    # TODO: Replace with private subnet IDs once a dedicated VPC is created.
    subnets          = data.aws_subnets.default.ids
    security_groups  = [aws_security_group.api.id]
    assign_public_ip = false   # Use a NAT gateway in production.
  }

  # TODO: Attach to an ALB target group for HTTPS termination and path routing.
  # load_balancer {
  #   target_group_arn = aws_lb_target_group.api.arn
  #   container_name   = "api"
  #   container_port   = 3001
  # }

  # Ignore task_definition changes on deploy (managed by the GitHub Actions pipeline).
  lifecycle {
    ignore_changes = [task_definition]
  }
}

# ── Security Group: API tasks ─────────────────────────────────────────────────
resource "aws_security_group" "api" {
  name        = "${var.app_name}-api-${var.environment}"
  description = "Allow inbound traffic to the ZenAgent API Fargate tasks."
  vpc_id      = data.aws_vpc.default.id

  # TODO: Restrict ingress to the ALB security group only.
  ingress {
    description = "API port from within VPC"
    from_port   = 3001
    to_port     = 3001
    protocol    = "tcp"
    cidr_blocks = [data.aws_vpc.default.cidr_block]
  }

  egress {
    description = "Allow all outbound traffic (internet via NAT)"
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }
}
