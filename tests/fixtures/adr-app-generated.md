---
id: "0003"
title: "Use PostgreSQL for the ledger"
status: accepted
date: 2026-02-14
supersedes: "0001"
supersededBy: ""
tags: ["data", "storage"]
---

## Context

We need ACID transactions.

## Decision

Use PostgreSQL 16.

## Consequences

Ops must run backups.

## Alternatives

DynamoDB: no multi-item transactions.

## Compliance

SOX audit trail.

## Notes

Revisit in Q3.
