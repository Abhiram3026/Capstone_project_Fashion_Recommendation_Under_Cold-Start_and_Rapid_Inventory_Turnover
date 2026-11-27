import React, { useEffect, useState } from 'react';
import { RefreshCw, ShieldCheck, Clock } from 'lucide-react';
import { ModelMetrics } from '../types';

interface MetricsResponse {
  metrics?: ModelMetrics;
  itemColdStartEvaluation?: ItemColdStartEvaluation | null;
}

interface ItemColdStartEvaluation {
  status: string;
  evaluated_at: string;
  recommendation_method: string;
  split_method: string;
  random_seed: number;
  holdout_fraction: number;
  cold_start_boost_applied: number;
  heldout_item_count: number;
  train_interaction_count: number;
  test_interaction_count: number;
  eligible_query_count: number;
  sampled_query_count: number;
  sampled_relevant_target_count: number;
  recommendation_count: number;
  hit_rate_at_10: number;
  precision_at_5: number;
  precision_at_10: number;
  recall_at_10: number;
  ndcg_at_10: number;
  mrr_at_10: number;
  cold_start_recommendation_coverage: number;
  stock_filter_compliance: number;
  metric_definitions: Record<string, string>;
  evaluation_note: string;
  method_results?: Record<string, {
    status: string;
    method: string;
    query_count: number;
    recommendation_count?: number;
    queries_without_recommendations?: number;
    reason?: string;
    metrics?: Record<string, number> | null;
  }>;
}

const formatMetric = (value: number | undefined, digits: number, percent = false) => {
  if (value === undefined || !Number.isFinite(value)) return 'Unavailable';
  return percent
    ? `${(value * 100).toFixed(digits)}%`
    : value.toFixed(digits);
};

export const ModelDashboardScreen: React.FC = () => {
  const [metrics, setMetrics] = useState<ModelMetrics | null>(null);
  const [itemColdStartEvaluation, setItemColdStartEvaluation] =
    useState<ItemColdStartEvaluation | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    void fetchMetrics();
  }, []);

  const fetchMetrics = async () => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const response = await fetch('/api/model/metrics');
      if (!response.ok) {
        throw new Error(`Metrics request failed (${response.status}).`);
      }
      const data: MetricsResponse = await response.json();
      setMetrics(data.metrics ?? null);
      setItemColdStartEvaluation(data.itemColdStartEvaluation ?? null);
    } catch (error) {
      setMetrics(null);
      setItemColdStartEvaluation(null);
      setErrorMessage(error instanceof Error ? error.message : 'Could not load evaluation results.');
    } finally {
      setIsLoading(false);
    }
  };

  const hasSavedEvaluation = Boolean(
    metrics &&
    metrics.status !== 'not_evaluated' &&
    metrics.testSetSize > 0 &&
    metrics.evaluatedAt
  );
  const hasValidItemColdStartComparison = Boolean(
    itemColdStartEvaluation &&
    itemColdStartEvaluation.status === 'evaluated' &&
    itemColdStartEvaluation.method_results &&
    [
      'metadata_tfidf',
      'training_transaction_popularity',
      'binary_item_item_cosine',
      'imagenet_resnet50_metadata_late_fusion',
    ].every((method) => Boolean(itemColdStartEvaluation.method_results?.[method])) &&
    itemColdStartEvaluation.method_results['imagenet_resnet50_metadata_late_fusion']?.status === 'evaluated' &&
    itemColdStartEvaluation.method_results['imagenet_resnet50_metadata_late_fusion']?.metrics
  );

  const metricCards = metrics && hasSavedEvaluation
    ? [
        { label: 'Precision@5', value: formatMetric(metrics.precisionAt5, 1, true) },
        { label: 'Precision@10', value: formatMetric(metrics.precisionAt10, 1, true) },
        { label: 'Recall@10', value: formatMetric(metrics.recallAt10, 1, true) },
        { label: 'NDCG@10', value: formatMetric(metrics.ndcgAt10, 3) },
        { label: 'Mean Reciprocal Rank', value: formatMetric(metrics.mrr, 3) },
        { label: 'Cold-Start Coverage', value: formatMetric(metrics.coldStartCoverageRate, 1, true) },
        { label: 'Stock Filter Compliance', value: formatMetric(metrics.outOfStockFilterCompliance, 1, true) },
      ]
    : [];

  return (
    <div className="mx-auto max-w-6xl space-y-8 pb-16">
      <header className="rounded-3xl border border-[#303030] bg-[#141414] p-6 sm:p-9">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="inline-flex items-center gap-2 text-[10px] font-mono font-semibold uppercase tracking-[0.16em] text-[#C9AD82]">
            <ShieldCheck className="h-4 w-4" />
            Saved evaluation results
          </div>
          <button
            onClick={fetchMetrics}
            disabled={isLoading}
            className="inline-flex items-center gap-2 rounded-full border border-[#303030] px-4 py-2 text-xs font-medium text-[#E5E5E5] transition-colors hover:border-[#C9AD82] hover:text-[#C9AD82] disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            Refresh results
          </button>
        </div>
        <h1 className="mt-5 font-editorial text-3xl font-semibold tracking-tight text-[#F5F5F5] sm:text-4xl">
          Model Evaluation
        </h1>
        <p className="mt-3 max-w-3xl text-sm leading-6 text-[#A3A3A3]">
          Metrics are shown only when an evaluation result is saved with a non-empty test set. Training loss, epochs, and inference latency are not reported here unless backed by saved measurements.
        </p>
        {hasSavedEvaluation && metrics && (
          <div className="mt-6 flex flex-wrap gap-x-8 gap-y-3 border-t border-[#303030] pt-5 text-xs text-[#A3A3A3]">
            <span className="inline-flex items-center gap-2">
              <Clock className="h-3.5 w-3.5 text-[#C9AD82]" />
              Evaluated {metrics.evaluatedAt}
            </span>
            <span>Test set: {metrics.testSetSize} items</span>
          </div>
        )}
      </header>

      {isLoading ? (
        <div className="rounded-3xl border border-[#303030] bg-[#141414] py-20 text-center">
          <RefreshCw className="mx-auto h-7 w-7 animate-spin text-[#C9AD82]" />
          <p className="mt-4 text-sm text-[#A3A3A3]">Checking for a saved evaluation…</p>
        </div>
      ) : !hasSavedEvaluation || !metrics ? (
        <div className="mx-auto max-w-2xl rounded-3xl border border-[#303030] bg-[#141414] px-6 py-14 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-[#303030] bg-[#1C1C1C] text-[#C9AD82]">
            <Clock className="h-6 w-6" />
          </div>
          <h2 className="mt-5 font-editorial text-2xl font-semibold text-[#F5F5F5]">
            Evaluation metrics unavailable
          </h2>
          <p className="mx-auto mt-2 max-w-lg text-sm leading-6 text-[#A3A3A3]">
            {errorMessage || metrics?.evaluationNote || 'No saved evaluation result with a non-empty test set was found. Metrics are intentionally omitted rather than estimated.'}
          </p>
          {errorMessage && (
            <button
              onClick={fetchMetrics}
              className="mt-6 rounded-full border border-[#C9AD82]/50 px-5 py-2.5 text-xs font-semibold text-[#C9AD82] transition-colors hover:bg-[#C9AD82] hover:text-[#0B0B0B]"
            >
              Try again
            </button>
          )}
        </div>
      ) : (
        <section className="space-y-4">
          <div>
            <span className="text-[10px] font-mono font-semibold uppercase tracking-[0.18em] text-[#C9AD82]">
              Reported by the saved run
            </span>
            <h2 className="mt-2 font-editorial text-2xl font-semibold text-[#F5F5F5]">
              Ranking and inventory metrics
            </h2>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {metricCards.map((metric) => (
              <article key={metric.label} className="rounded-2xl border border-[#303030] bg-[#141414] p-5">
                <span className="block text-[10px] font-mono uppercase tracking-wider text-[#8A8A8A]">
                  {metric.label}
                </span>
                <span className="mt-3 block font-mono text-2xl font-semibold text-[#F5F5F5]">
                  {metric.value}
                </span>
              </article>
            ))}
          </div>
          {metrics.evaluationNote && (
            <p className="rounded-2xl border border-[#303030] bg-[#141414] p-4 text-xs leading-5 text-[#A3A3A3]">
              {metrics.evaluationNote}
            </p>
          )}
        </section>
      )}

      <section className="space-y-4">
        <header className="rounded-3xl border border-[#303030] bg-[#141414] p-6 sm:p-8">
          <span className="text-[10px] font-mono font-semibold uppercase tracking-[0.18em] text-[#C9AD82]">
            Separate simulated experiment
          </span>
          <h2 className="mt-3 font-editorial text-2xl font-semibold text-[#F5F5F5] sm:text-3xl">
            Simulated Item Cold-Start Evaluation
          </h2>
          <p className="mt-3 max-w-3xl text-sm leading-6 text-[#A3A3A3]">
            All interactions for a seeded subset of items are withheld from training. New comparison runs score metadata, training-only popularity, item-item collaborative filtering, and the pretrained ImageNet ResNet50 plus metadata baseline over the same customer queries and available catalog.
          </p>
        </header>

        {!hasValidItemColdStartComparison || !itemColdStartEvaluation ? (
          <div className="rounded-3xl border border-[#303030] bg-[#141414] p-6 text-sm leading-6 text-[#A3A3A3]">
            {itemColdStartEvaluation
              ? `The saved item cold-start run from ${itemColdStartEvaluation.evaluated_at} has no complete per-method comparison, so its metrics are not presented as current comparison results.`
              : 'No saved multi-method item cold-start comparison is available.'}
            {' '}Build the local visual feature cache with <code className="text-[#C9AD82]">python visual_features.py --build-catalog-cache</code>, then run <code className="text-[#C9AD82]">python evaluate.py --item-cold-start</code> from <code>backend_fastapi</code>.
          </div>
        ) : (
          <>
            <div className="rounded-2xl border border-[#303030] bg-[#141414] p-5 text-xs leading-5 text-[#A3A3A3]">
              <div className="flex flex-wrap gap-x-7 gap-y-2">
                <span>Evaluated {itemColdStartEvaluation.evaluated_at}</span>
                <span>Split seed: {itemColdStartEvaluation.random_seed}</span>
                <span>Held-out fraction: {(itemColdStartEvaluation.holdout_fraction * 100).toFixed(0)}%</span>
                <span>Held-out items: {itemColdStartEvaluation.heldout_item_count}</span>
                <span>Eligible customers: {itemColdStartEvaluation.eligible_query_count}</span>
                <span>Test interactions: {itemColdStartEvaluation.test_interaction_count}</span>
                <span>Scored customer queries: {itemColdStartEvaluation.sampled_query_count}</span>
                <span>Relevant item targets: {itemColdStartEvaluation.sampled_relevant_target_count}</span>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {[
                { label: 'Hit Rate@10', value: formatMetric(itemColdStartEvaluation.hit_rate_at_10, 1, true) },
                { label: 'Precision@5', value: formatMetric(itemColdStartEvaluation.precision_at_5, 1, true) },
                { label: 'Precision@10', value: formatMetric(itemColdStartEvaluation.precision_at_10, 1, true) },
                { label: 'Recall@10', value: formatMetric(itemColdStartEvaluation.recall_at_10, 1, true) },
                { label: 'NDCG@10', value: formatMetric(itemColdStartEvaluation.ndcg_at_10, 3) },
                { label: 'MRR@10', value: formatMetric(itemColdStartEvaluation.mrr_at_10, 3) },
                { label: 'Cold-start coverage', value: formatMetric(itemColdStartEvaluation.cold_start_recommendation_coverage, 1, true) },
                { label: 'Stock filter compliance', value: formatMetric(itemColdStartEvaluation.stock_filter_compliance, 1, true) },
              ].map((metric) => (
                <article key={metric.label} className="rounded-2xl border border-[#303030] bg-[#141414] p-5">
                  <span className="block text-[10px] font-mono uppercase tracking-wider text-[#8A8A8A]">
                    {metric.label}
                  </span>
                  <span className="mt-3 block font-mono text-2xl font-semibold text-[#F5F5F5]">
                    {metric.value}
                  </span>
                </article>
              ))}
            </div>
            {itemColdStartEvaluation.method_results && (
              <div className="rounded-2xl border border-[#303030] bg-[#141414] p-5">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#C9AD82]">
                  Same-split method comparison
                </h3>
                <p className="mt-2 text-xs leading-5 text-[#A3A3A3]">
                  Ranking metrics use the same held-out interactions, query sample, in-stock candidate pool, and cutoff. Similarity and popularity scores themselves are not compared as quality metrics.
                </p>
                <p className="mt-2 rounded-xl border border-[#C9AD82]/30 bg-[#C9AD82]/5 p-3 text-xs leading-5 text-[#C9AD82]">
                  This run scores {itemColdStartEvaluation.sampled_query_count} customer queries and is exploratory; observed differences do not establish that one method is superior. Use broader samples and multiple split seeds before drawing performance conclusions.
                </p>
                <div className="mt-4 grid gap-3 md:grid-cols-2">
                  {Object.entries(itemColdStartEvaluation.method_results).map(([key, result]) => (
                    <article key={key} className="rounded-xl border border-[#303030] bg-[#101010] p-4">
                      <div className="flex items-start justify-between gap-3">
                        <h4 className="text-sm font-semibold text-[#F5F5F5]">
                          {result.method.replaceAll('_', ' ')}
                        </h4>
                        <span className="shrink-0 rounded-full bg-[#1C1C1C] px-2 py-0.5 text-[10px] font-mono text-[#C9AD82]">
                          {result.status}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-[#8A8A8A]">
                        Queries: {result.query_count} · Recommendations: {result.recommendation_count ?? 0}
                      </p>
                      {result.metrics ? (
                        <dl className="mt-3 grid grid-cols-3 gap-2 text-[10px]">
                          {[
                            ['HR@10', result.metrics.hit_rate_at_10],
                            ['Recall@10', result.metrics.recall_at_10],
                            ['NDCG@10', result.metrics.ndcg_at_10],
                            ['MRR@10', result.metrics.mrr_at_10],
                            ['P@5', result.metrics.precision_at_5],
                            ['P@10', result.metrics.precision_at_10],
                          ].map(([label, value]) => (
                            <div key={String(label)} className="rounded-lg bg-[#1C1C1C] p-2">
                              <dt className="text-[#8A8A8A]">{label}</dt>
                              <dd className="mt-1 font-mono text-sm text-[#F5F5F5]">
                                {typeof value === 'number' ? value.toFixed(3) : 'Unavailable'}
                              </dd>
                            </div>
                          ))}
                        </dl>
                      ) : (
                        <p className="mt-3 text-xs leading-5 text-[#A3A3A3]">
                          {result.reason || 'Metrics are unavailable for this method.'}
                        </p>
                      )}
                    </article>
                  ))}
                </div>
              </div>
            )}
            <div className="rounded-2xl border border-[#303030] bg-[#141414] p-5">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#C9AD82]">
                Split, denominators & integrity
              </h3>
              <p className="mt-3 text-xs leading-5 text-[#A3A3A3]">
                {itemColdStartEvaluation.evaluation_note}
              </p>
              <ul className="mt-3 space-y-2 text-xs leading-5 text-[#A3A3A3]">
                {Object.entries(itemColdStartEvaluation.metric_definitions).map(([name, definition]) => (
                  <li key={name}><span className="text-[#E5E5E5]">{name.replaceAll('_', ' ')}:</span> {definition}</li>
                ))}
              </ul>
            </div>
          </>
        )}
      </section>
    </div>
  );
};
