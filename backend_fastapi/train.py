"""Synthetic architecture smoke test; it does not train on fashion catalog data."""

import os
import torch
import numpy as np
from torch.utils.data import Dataset, DataLoader
from models import MultimodalFashionEncoder, FashionTripletLoss

class SyntheticFashionTripletDataset(Dataset):
    """Random tensors with random category labels; not evidence of fashion retrieval."""

    def __init__(self, num_samples: int = 500, visual_dim: int = 64, metadata_dim: int = 32):
        self.num_samples = num_samples
        # Simulates visual and metadata feature tensors with category clusters
        self.visual_features = torch.randn(num_samples, visual_dim)
        self.metadata_features = torch.randn(num_samples, metadata_dim)
        self.categories = torch.randint(0, 6, (num_samples,))

    def __len__(self):
        return self.num_samples

    def __getitem__(self, idx):
        anchor_cat = self.categories[idx]
        
        # Positive: same category
        pos_indices = (self.categories == anchor_cat).nonzero(as_tuple=True)[0]
        pos_idx = pos_indices[torch.randint(0, len(pos_indices), (1,)).item()]

        # Negative: different category
        neg_indices = (self.categories != anchor_cat).nonzero(as_tuple=True)[0]
        neg_idx = neg_indices[torch.randint(0, len(neg_indices), (1,)).item()]

        return (
            (self.visual_features[idx], self.metadata_features[idx]),
            (self.visual_features[pos_idx], self.metadata_features[pos_idx]),
            (self.visual_features[neg_idx], self.metadata_features[neg_idx])
        )

def train_model(epochs: int = 15, batch_size: int = 32, lr: float = 0.001):
    print(f"Starting synthetic encoder smoke test for {epochs} epochs...")
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    print(f"Device: {device}")

    model = MultimodalFashionEncoder(visual_dim=64, metadata_dim=32, embedding_dim=128).to(device)
    criterion = FashionTripletLoss(margin=0.2)
    optimizer = torch.optim.AdamW(model.parameters(), lr=lr, weight_decay=1e-4)

    dataset = SyntheticFashionTripletDataset(num_samples=600)
    dataloader = DataLoader(dataset, batch_size=batch_size, shuffle=True)

    history = []
    for epoch in range(1, epochs + 1):
        model.train()
        total_loss = 0.0
        for batch_idx, ((a_v, a_m), (p_v, p_m), (n_v, n_m)) in enumerate(dataloader):
            a_v, a_m = a_v.to(device), a_m.to(device)
            p_v, p_m = p_v.to(device), p_m.to(device)
            n_v, n_m = n_v.to(device), n_m.to(device)

            optimizer.zero_grad()
            emb_anchor = model(a_v, a_m)
            emb_pos = model(p_v, p_m)
            emb_neg = model(n_v, n_m)

            loss = criterion(emb_anchor, emb_pos, emb_neg)
            loss.backward()
            optimizer.step()

            total_loss += loss.item()

        avg_loss = total_loss / len(dataloader)
        history.append({"epoch": epoch, "loss": round(avg_loss, 4)})
        if epoch % 5 == 0 or epoch == epochs:
            print(f"Epoch [{epoch}/{epochs}] - Triplet Margin Loss: {avg_loss:.4f}")

    # This checkpoint is synthetic-only and is not used by the application.
    os.makedirs("./checkpoints", exist_ok=True)
    checkpoint_path = "./checkpoints/multimodal_fashion_model.pt"
    torch.save(model.state_dict(), checkpoint_path)
    print(f"Synthetic prototype checkpoint saved to {checkpoint_path}")
    return history

if __name__ == "__main__":
    train_model(epochs=15)
