import type { TokenUsage, UsageRecord } from '@shared/types';
import { all, run } from '../db/database';
import { newId, nowIso } from '../core/ids';
import { getSettings } from './settings';

/**
 * Registra consumo. O custo só é estimado quando o usuário cadastrou o preço do
 * modelo em Configurações → Custos (nunca inventamos preços).
 */
export function recordUsage(input: {
  providerId: string;
  model: string;
  operation: string;
  usage?: TokenUsage | null;
  units?: number | null;
  unitLabel?: string | null;
  projectId?: string | null;
  correlationId?: string | null;
}): UsageRecord {
  const price = getSettings().pricing[`${input.providerId}:${input.model}`];
  const inTok = input.usage?.inputTokens ?? null;
  const outTok = input.usage?.outputTokens ?? null;
  const cost =
    price && (inTok != null || outTok != null)
      ? ((inTok ?? 0) * price.inputPerMTok + (outTok ?? 0) * price.outputPerMTok) / 1_000_000
      : null;
  const rec: UsageRecord = {
    id: newId('use_'),
    ts: nowIso(),
    providerId: input.providerId,
    model: input.model,
    operation: input.operation,
    inputTokens: inTok,
    outputTokens: outTok,
    units: input.units ?? null,
    unitLabel: input.unitLabel ?? null,
    estimatedCostUsd: cost,
    projectId: input.projectId ?? null,
    correlationId: input.correlationId ?? null,
  };
  run(
    `INSERT INTO usage_records (id, ts, provider_id, model, operation, input_tokens, output_tokens, units, unit_label, estimated_cost_usd, project_id, correlation_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    rec.id, rec.ts, rec.providerId, rec.model, rec.operation, rec.inputTokens, rec.outputTokens, rec.units, rec.unitLabel,
    rec.estimatedCostUsd, rec.projectId, rec.correlationId,
  );
  return rec;
}

export interface UsageSummary {
  sinceDays: number;
  byProvider: Array<{
    providerId: string;
    model: string;
    operations: number;
    inputTokens: number;
    outputTokens: number;
    units: number;
    unitLabel: string | null;
    estimatedCostUsd: number | null;
    hasUnpricedOperations: boolean;
  }>;
  totalEstimatedCostUsd: number | null;
}

export function usageSummary(sinceDays: number, projectId?: string): UsageSummary {
  const since = new Date(Date.now() - sinceDays * 86400_000).toISOString();
  const where = projectId ? 'WHERE ts >= ? AND project_id = ?' : 'WHERE ts >= ?';
  const params = projectId ? [since, projectId] : [since];
  const rows = all<{
    provider_id: string;
    model: string;
    n: number;
    inp: number | null;
    outp: number | null;
    units: number | null;
    unit_label: string | null;
    cost: number | null;
    unpriced: number;
  }>(
    `SELECT provider_id, model, COUNT(*) n, SUM(input_tokens) inp, SUM(output_tokens) outp, SUM(units) units,
            MAX(unit_label) unit_label, SUM(estimated_cost_usd) cost,
            SUM(CASE WHEN estimated_cost_usd IS NULL THEN 1 ELSE 0 END) unpriced
     FROM usage_records ${where} GROUP BY provider_id, model ORDER BY n DESC`,
    ...params,
  );
  const byProvider = rows.map((r) => ({
    providerId: r.provider_id,
    model: r.model,
    operations: r.n,
    inputTokens: r.inp ?? 0,
    outputTokens: r.outp ?? 0,
    units: r.units ?? 0,
    unitLabel: r.unit_label,
    estimatedCostUsd: r.cost,
    hasUnpricedOperations: r.unpriced > 0,
  }));
  const priced = byProvider.filter((b) => b.estimatedCostUsd != null);
  return {
    sinceDays,
    byProvider,
    totalEstimatedCostUsd: priced.length ? priced.reduce((a, b) => a + (b.estimatedCostUsd ?? 0), 0) : null,
  };
}
