import torch
import torch.nn as nn
import torch.nn.functional as F

from ink import CHANNELS, CLASSES


class Net(nn.Module):
    """Three small convolutions, then two dense layers. The first dense layer is also what tells letters of
    one writer apart, so the app compares its 96 numbers with those of the owner's own samples."""

    def __init__(self, widths=(16, 32, 48), feature=96):
        super().__init__()
        a, b, c = widths
        self.c1, self.n1 = nn.Conv2d(CHANNELS, a, 3, padding=1), nn.BatchNorm2d(a)
        self.c2, self.n2 = nn.Conv2d(a, b, 3, padding=1), nn.BatchNorm2d(b)
        self.c3, self.n3 = nn.Conv2d(b, c, 3, padding=1), nn.BatchNorm2d(c)
        self.f1, self.f2 = nn.Linear(c * 4, feature), nn.Linear(feature, CLASSES)
        self.drop = nn.Dropout(0.25)

    def feature(self, x):
        for conv, norm in ((self.c1, self.n1), (self.c2, self.n2), (self.c3, self.n3)):
            x = F.max_pool2d(F.relu(norm(conv(x))), 2)
        return F.relu(self.f1(x.flatten(1)))

    def forward(self, x):
        return self.f2(self.drop(self.feature(x)))
