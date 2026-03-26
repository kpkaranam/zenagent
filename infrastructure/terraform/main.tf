# ─────────────────────────────────────────────────────────────────────────────
# ZenAgent — Terraform root module
#
# Purpose : Bootstrap the AWS provider and remote state backend.
#           All resources are defined in the sibling *.tf files.
#
# Status  : STUB — fill in real values before running `terraform apply`.
#           Search for "TODO" comments for every required substitution.
# ─────────────────────────────────────────────────────────────────────────────

terraform {
  required_version = ">= 1.7.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.40"
    }
  }

  # Remote state: store the .tfstate file in S3 so the team shares a single
  # source of truth and concurrent runs are safely locked via DynamoDB.
  #
  # TODO: Create the S3 bucket and DynamoDB table before running init.
  #       Commands:
  #         aws s3api create-bucket --bucket zenagent-terraform-state --region us-east-1
  #         aws dynamodb create-table \
  #           --table-name zenagent-terraform-locks \
  #           --attribute-definitions AttributeName=LockID,AttributeType=S \
  #           --key-schema AttributeName=LockID,KeyType=HASH \
  #           --billing-mode PAY_PER_REQUEST
  backend "s3" {
    # TODO: Replace with your actual bucket name and AWS account details.
    bucket         = "zenagent-terraform-state"          # TODO
    key            = "production/terraform.tfstate"
    region         = "us-east-1"
    encrypt        = true
    dynamodb_table = "zenagent-terraform-locks"          # TODO
  }
}

# ── AWS provider ─────────────────────────────────────────────────────────────
# Credentials are resolved from the standard chain (env vars > ~/.aws/credentials
# > OIDC role in CI). Never hardcode credentials here.
provider "aws" {
  region = var.aws_region

  default_tags {
    tags = {
      Project     = "zenagent"
      Environment = var.environment
      ManagedBy   = "terraform"
    }
  }
}

# ── VPC (data source) ─────────────────────────────────────────────────────────
# We reference the existing default VPC for the initial deployment.
# TODO: Replace with a dedicated VPC module (e.g. terraform-aws-modules/vpc)
#       once the account topology is finalised.
data "aws_vpc" "default" {
  default = true
}

data "aws_subnets" "default" {
  filter {
    name   = "vpc-id"
    values = [data.aws_vpc.default.id]
  }
}
