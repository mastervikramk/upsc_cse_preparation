from django.db import models


def embedding_field():
    return models.JSONField(null=True, blank=True)
