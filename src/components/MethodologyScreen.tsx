import React from 'react';
import { 
  BookOpen, 
  Cpu, 
  Layers, 
  Award, 
  FileCode, 
  CheckCircle2, 
  ShieldCheck, 
  Terminal,
  Database,
  BarChart2
} from 'lucide-react';

export const MethodologyScreen: React.FC = () => {
  return (
    <div className="space-y-12 max-w-5xl mx-auto pb-16">
      {/* Paper Header */}
      <article className="bg-[#141414] border border-[#303030] rounded-3xl p-6 sm:p-12 shadow-xs space-y-10">
        <div className="space-y-3 border-b border-[#303030] pb-8">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-3 py-1 rounded-full text-[10px] font-mono font-bold bg-[#0B0B0B] text-[#F5F5F5]">
              BTech Capstone Thesis &bull; Final Project Defense
            </span>
            <span className="text-xs font-mono text-[#8A8A8A]">
              Department of Computer Science & Engineering
            </span>
          </div>

          <h1 className="font-editorial text-3xl sm:text-5xl font-bold text-[#F5F5F5] tracking-tight leading-tight">
            Fashion Recommendation Under Cold-Start and Rapid Inventory Turnover
          </h1>

          <p className="text-sm font-mono text-[#C9AD82]">
            Live baselines plus the proposed fashion-trained model, which remains unvalidated
          </p>

          <div className="rounded-2xl border border-[#C9AD82]/30 bg-[#141414] p-4 text-xs leading-relaxed text-[#A3A3A3]">
            <strong className="text-[#C9AD82]">Implementation note:</strong> The default recommender uses saved H&amp;M TF-IDF or metadata TF-IDF. An optional visual baseline late-fuses ImageNet ResNet50 features with metadata similarity at equal weights. It uses generic pretrained weights, not a fashion-trained shared encoder.
          </div>
        </div>

        {/* Abstract Box */}
        <section className="bg-[#141414] border-l-4 border-[#8C6D4F] p-6 rounded-r-2xl space-y-2">
          <h2 className="text-xs font-mono font-bold uppercase tracking-wider text-[#C9AD82]">
            Research Abstract
          </h2>
          <p className="text-xs sm:text-sm text-[#E5E5E5] leading-relaxed font-sans">
            This capstone studies item cold-start and inventory turnover in fashion recommendation. The live visual baseline compares generic ImageNet image features and catalog metadata using separate cosine similarities. A fashion-trained shared metric-learning encoder remains a research goal, not a validated model in this application.
            Evaluation outcomes are shown only when produced by the reproducible item-holdout run; see the dashboard.
          </p>
        </section>

        <section className="grid gap-4 md:grid-cols-2">
          <div className="rounded-2xl border border-[#303030] bg-[#141414] p-5">
            <h2 className="font-editorial text-xl font-semibold text-[#F5F5F5]">
              What runs in this application
            </h2>
            <ul className="mt-3 space-y-2 text-xs leading-5 text-[#A3A3A3]">
              <li><strong className="text-[#E5E5E5]">Default recommendations:</strong> saved H&amp;M TF-IDF when the article is represented; otherwise metadata TF-IDF.</li>
              <li><strong className="text-[#E5E5E5]">Comparison methods:</strong> metadata TF-IDF, training-only popularity, transaction-backed item-item cosine, and ImageNet ResNet50 plus metadata late fusion.</li>
              <li><strong className="text-[#E5E5E5]">Image search:</strong> uploaded and catalog pixels share the same ImageNet ResNet50 representation; it is not fashion-fine-tuned or calibrated.</li>
              <li><strong className="text-[#E5E5E5]">Availability:</strong> when enabled, products require both <code>in_stock = 1</code> and <code>stock_count &gt; 0</code>.</li>
            </ul>
          </div>
          <div className="rounded-2xl border border-[#303030] bg-[#141414] p-5">
            <h2 className="font-editorial text-xl font-semibold text-[#F5F5F5]">
              Research contribution and fair evaluation
            </h2>
            <p className="mt-3 text-xs leading-5 text-[#A3A3A3]">
              Popularity gives an unseen item no training demand, and item-item collaborative filtering has no co-occurrence evidence for that item. Metadata can still score its catalog attributes. The current visual baseline adds generic image features; only a controlled item-level holdout can establish whether that addition improves ranking.
            </p>
            <p className="mt-2 text-xs leading-5 text-[#A3A3A3]">
              The item-level experiment withholds every interaction for selected test items from training. It compares methods on the same sampled users, in-stock candidate catalog, and ranking metrics; raw cosine scores and transaction counts are not directly comparable.
            </p>
          </div>
        </section>

        {/* Section 1: Problem Statement */}
        <section className="space-y-4">
          <div className="flex items-center gap-2">
            <span className="w-6 h-6 rounded-full bg-[#141414] border border-[#303030] text-[#C9AD82] font-mono text-xs font-bold flex items-center justify-center">
              1
            </span>
            <h2 className="font-editorial text-2xl font-bold text-[#F5F5F5]">
              Problem Statement
            </h2>
          </div>

          <p className="text-xs sm:text-sm text-[#A3A3A3] leading-relaxed font-sans">
            Let <em className="font-serif">U</em> denote a set of consumers, <em className="font-serif">I</em> an active catalog of items, and <strong className="font-mono">R &isin; &#8477;<sup>|U| &times; |I|</sup></strong>
            the implicit user-item interaction matrix. In fast-fashion supply chains, inventory replenishment is rapid and transient:
          </p>

          <div className="p-4 bg-[#0B0B0B] text-[#C9AD82] font-mono text-xs rounded-2xl overflow-x-auto shadow-inner">
            {"\\forall i_{new} \\in \\mathcal{I}_{cold}: \\quad \\sum_{u \\in \\mathcal{U}} \\mathbf{R}[u, i_{new}] = 0"}
          </div>

          <p className="text-xs sm:text-sm text-[#A3A3A3] leading-relaxed font-sans">
            For a new item with no interaction records, collaborative filtering methods based on user-item interactions may lack the evidence needed to produce a personalized item representation.
            Availability filtering can also be used to avoid returning depleted items.
          </p>
        </section>

        {/* Section 2: Mathematical Formulation */}
        <section className="space-y-4">
          <div className="flex items-center gap-2">
            <span className="w-6 h-6 rounded-full bg-[#141414] border border-[#303030] text-[#C9AD82] font-mono text-xs font-bold flex items-center justify-center">
              2
            </span>
            <h2 className="font-editorial text-2xl font-bold text-[#F5F5F5]">
              Mathematical Formulation
            </h2>
          </div>

          <p className="text-xs sm:text-sm text-[#A3A3A3] leading-relaxed font-sans">
            Each apparel item <em className="font-serif">i</em> is represented by a dual stream extracted upon database entry:
          </p>

          <ul className="list-disc pl-5 text-xs sm:text-sm text-[#A3A3A3] space-y-1.5 font-sans">
            <li>
              <strong>Visual Feature Stream (<em className="font-mono">v<sub>i</sub> &isin; &#8477;<sup>64</sup></em>):</strong> RGB/HSV color space moments, luminance distribution, and silhouette aspect ratios.
            </li>
            <li>
              <strong>Metadata Semantic Stream (<em className="font-mono">m<sub>i</sub> &isin; &#8477;<sup>32</sup></em>):</strong> One-hot department categories, textile composition (e.g. 100% Cashmere, Selvedge Denim, Raw Silk), and curated aesthetic tags.
            </li>
          </ul>

          <div className="p-4 bg-[#0B0B0B] text-[#C9AD82] font-mono text-xs rounded-2xl overflow-x-auto space-y-2 shadow-inner">
            <div>{"z_i = \\text{LayerNorm}\\Big(\\mathbf{W}_f \\big[ \\mathbf{W}_v v_i \\, \\Vert \\, \\mathbf{W}_m m_i \\big] + b_f\\Big)"}</div>
            <div>{"\\hat{z}_i = \\frac{z_i}{\\|z_i\\|_2} \\quad \\text{(L2 Unit Sphere Normalization)}"}</div>
          </div>
        </section>

        {/* Section 3: Triplet Loss Equation */}
        <section className="space-y-4">
          <div className="flex items-center gap-2">
            <span className="w-6 h-6 rounded-full bg-[#141414] border border-[#303030] text-[#C9AD82] font-mono text-xs font-bold flex items-center justify-center">
              3
            </span>
            <h2 className="font-editorial text-2xl font-bold text-[#F5F5F5]">
              Triplet Loss Equation & Metric Optimization
            </h2>
          </div>

          <p className="text-xs sm:text-sm text-[#A3A3A3] leading-relaxed font-sans">
            The neural projection head is optimized through triplet tuples <strong className="font-mono">(a, p, n)</strong>, where:
            <em className="font-serif"> a</em> is an anchor garment,
            <em className="font-serif"> p</em> is a stylistically cohesive positive garment, and
            <em className="font-serif"> n</em> is an incongruous negative garment:
          </p>

          <div className="p-4 bg-[#0B0B0B] text-[#81C784] font-mono text-xs rounded-2xl overflow-x-auto shadow-inner">
            {"\\mathcal{L}_{triplet}(a, p, n) = \\max\\Big(0, \\; \\mathcal{D}(\\hat{z}_a, \\hat{z}_p) - \\mathcal{D}(\\hat{z}_a, \\hat{z}_n) + \\alpha\\Big)"}
          </div>

          <p className="text-xs sm:text-sm text-[#A3A3A3] leading-relaxed font-sans">
            Here, <strong className="font-mono">&alpha; = 0.20</strong> represents the minimum metric separation margin, and <strong className="font-mono">&Dscr;(u, v) = 1 - (u &bull; v)</strong> denotes cosine distance on normalized spheres.
          </p>
        </section>

        {/* Section 4: Neural Architecture */}
        <section className="space-y-4">
          <div className="flex items-center gap-2">
            <span className="w-6 h-6 rounded-full bg-[#141414] border border-[#303030] text-[#C9AD82] font-mono text-xs font-bold flex items-center justify-center">
              4
            </span>
            <h2 className="font-editorial text-2xl font-bold text-[#F5F5F5]">
              Neural Architecture
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs font-sans">
            <div className="p-4 rounded-2xl bg-[#141414] border border-[#303030] space-y-2">
              <span className="text-[10px] font-mono uppercase text-[#C9AD82] font-bold block">
                Visual Stream
              </span>
              <p className="font-bold text-[#F5F5F5]">ResNet / Linear Projection</p>
              <p className="text-[11px] text-[#A3A3A3]">
                Transforms raw image / color moment vectors (64-D) into dense representation space with ReLU non-linearities.
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-[#141414] border border-[#303030] space-y-2">
              <span className="text-[10px] font-mono uppercase text-[#C9AD82] font-bold block">
                Semantic Stream
              </span>
              <p className="font-bold text-[#F5F5F5]">Metadata MLP</p>
              <p className="text-[11px] text-[#A3A3A3]">
                Encodes fabric composition, departmental silhouettes, and brand price-tier vectors (32-D) via dense layers.
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-[#141414] border border-[#303030] space-y-2">
              <span className="text-[10px] font-mono uppercase text-[#C9AD82] font-bold block">
                Multimodal Head
              </span>
              <p className="font-bold text-[#F5F5F5]">LayerNorm Fusion</p>
              <p className="text-[11px] text-[#A3A3A3]">
                Concatenates streams, projects through 128-D linear transformation, and enforces L2 unit-norm regularization.
              </p>
            </div>
          </div>
        </section>

        {/* Section 5: Offline vs. Online Evaluation Protocol */}
        <section className="space-y-4">
          <div className="flex items-center gap-2">
            <span className="w-6 h-6 rounded-full bg-[#141414] border border-[#303030] text-[#C9AD82] font-mono text-xs font-bold flex items-center justify-center">
              5
            </span>
            <h2 className="font-editorial text-2xl font-bold text-[#F5F5F5]">
              Offline vs. Online Evaluation Protocol
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-xs font-sans">
            <div className="p-5 rounded-2xl bg-[#141414] border border-[#303030] space-y-3">
              <h3 className="font-editorial font-bold text-base text-[#F5F5F5]">
                Offline Test Split Benchmark
              </h3>
              <ul className="list-disc pl-4 space-y-1.5 text-[#A3A3A3]">
                <li><strong>Held-out Item Partition:</strong> A held-out item split with interaction history withheld for the cold-start evaluation.</li>
                <li><strong>Ranking Precision:</strong> Precision@5, Precision@10, and Recall@10 against known outfit pairings.</li>
                <li><strong>Ranking Position:</strong> NDCG@10 (Discounted Cumulative Gain) and MRR (Mean Reciprocal Rank).</li>
              </ul>
            </div>

            <div className="p-5 rounded-2xl bg-[#141414] border border-[#303030] space-y-3">
              <h3 className="font-editorial font-bold text-base text-[#F5F5F5]">
                Online Simulation Protocol
              </h3>
              <ul className="list-disc pl-4 space-y-1.5 text-[#A3A3A3]">
                <li><strong>Stock Turnover Simulation:</strong> Instant stock depletion to test out-of-stock gating compliance.</li>
                <li><strong>Cold-Start Exposure:</strong> Share of returned recommendations with no training interactions in the evaluation split.</li>
                <li><strong>Inference Latency:</strong> Report only when a measured result is saved; no latency result is claimed here.</li>
              </ul>
            </div>
          </div>
        </section>

        {/* Section 6: Dataset Summary */}
        <section className="space-y-4">
          <div className="flex items-center gap-2">
            <span className="w-6 h-6 rounded-full bg-[#141414] border border-[#303030] text-[#C9AD82] font-mono text-xs font-bold flex items-center justify-center">
              6
            </span>
            <h2 className="font-editorial text-2xl font-bold text-[#F5F5F5]">
              Dataset & Inventory Summary
            </h2>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs font-mono">
              <thead className="bg-[#141414] text-[#8A8A8A] uppercase text-[10px] border-y border-[#303030]">
                <tr>
                  <th className="py-3 px-4">Dataset Partition</th>
                  <th className="py-3 px-4">Garment Count</th>
                  <th className="py-3 px-4">Modality Coverage</th>
                  <th className="py-3 px-4">Cold-Start Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#303030]">
                <tr>
                  <td className="py-3 px-4 font-bold text-[#F5F5F5]">Core Catalog (In-Stock)</td>
                  <td className="py-3 px-4">See live catalog</td>
                  <td className="py-3 px-4 text-[#C9AD82]">Catalog fields vary by item</td>
                  <td className="py-3 px-4 text-[#2E7D32]">Based on returned API data</td>
                </tr>
                <tr>
                  <td className="py-3 px-4 font-bold text-[#F5F5F5]">Cold-Start Test Partition</td>
                  <td className="py-3 px-4">Not fixed</td>
                  <td className="py-3 px-4 text-[#C9AD82]">Catalog fields vary by item</td>
                  <td className="py-3 px-4 text-[#C9AD82] font-bold">All item interactions held out from training</td>
                </tr>
                <tr>
                  <td className="py-3 px-4 font-bold text-[#F5F5F5]">Depleted Out-of-Stock Partition</td>
                  <td className="py-3 px-4">Dynamic</td>
                  <td className="py-3 px-4 text-[#C9AD82]">Catalog metadata</td>
                  <td className="py-3 px-4 text-[#D32F2F]">Inventory behavior depends on selected API options</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        {/* Academic Citation Footer */}
        <div className="pt-6 border-t border-[#303030] text-xs font-mono text-[#8A8A8A] space-y-1">
          <div>Department of Computer Science & Engineering &bull; BTech Capstone Project 2026</div>
          <div>Advisors & Faculty Defense Committee: AI / Machine Learning & Information Retrieval Group</div>
        </div>
      </article>
    </div>
  );
};
