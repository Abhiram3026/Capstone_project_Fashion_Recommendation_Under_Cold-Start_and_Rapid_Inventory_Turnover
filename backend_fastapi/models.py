"""Experimental projection architecture and metric loss; no validated checkpoint is included."""

import torch
import torch.nn as nn
import torch.nn.functional as F

class MultimodalFashionEncoder(nn.Module):
    """
    Two-stream projection prototype. Its expected feature dimensions are not
    produced by the current training script, which uses random synthetic inputs.
    The dense fusion head is not cross-attention.
    """
    def __init__(self, visual_dim: int = 64, metadata_dim: int = 32, embedding_dim: int = 128):
        super(MultimodalFashionEncoder, self).__init__()
        
        # Visual feature branch
        self.visual_fc = nn.Sequential(
            nn.Linear(visual_dim, 128),
            nn.BatchNorm1d(128),
            nn.ReLU(),
            nn.Dropout(0.2),
            nn.Linear(128, embedding_dim)
        )
        
        # Metadata / attribute branch
        self.metadata_fc = nn.Sequential(
            nn.Linear(metadata_dim, 64),
            nn.BatchNorm1d(64),
            nn.ReLU(),
            nn.Dropout(0.1),
            nn.Linear(64, embedding_dim)
        )
        
        # Joint multimodal fusion head
        self.fusion_head = nn.Sequential(
            nn.Linear(embedding_dim * 2, embedding_dim),
            nn.LayerNorm(embedding_dim),
            nn.ReLU(),
            nn.Linear(embedding_dim, embedding_dim)
        )

    def forward(self, visual_feat: torch.Tensor, metadata_feat: torch.Tensor) -> torch.Tensor:
        v_emb = self.visual_fc(visual_feat)
        m_emb = self.metadata_fc(metadata_feat)
        
        # Concatenate and fuse
        fused = torch.cat([v_emb, m_emb], dim=-1)
        joint_emb = self.fusion_head(fused)
        
        # L2-normalization for cosine distance metric learning
        return F.normalize(joint_emb, p=2, dim=-1)


class FashionTripletLoss(nn.Module):
    """
    Generic cosine triplet-margin loss. The synthetic trainer's random inputs
    and category labels do not make this a learned fashion similarity model.
    """
    def __init__(self, margin: float = 0.2):
        super(FashionTripletLoss, self).__init__()
        self.margin = margin

    def forward(self, anchor: torch.Tensor, positive: torch.Tensor, negative: torch.Tensor) -> torch.Tensor:
        # Cosine distance: 1 - cosine_similarity
        pos_dist = 1.0 - F.cosine_similarity(anchor, positive)
        neg_dist = 1.0 - F.cosine_similarity(anchor, negative)
        loss = torch.clamp(pos_dist - neg_dist + self.margin, min=0.0)
        return torch.mean(loss)
