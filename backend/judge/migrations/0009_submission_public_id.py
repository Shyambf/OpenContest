import uuid
from django.db import migrations, models


def populate_public_ids(apps, schema_editor):
    Submission = apps.get_model("judge", "Submission")
    for sub in Submission.objects.filter(public_id__isnull=True).iterator():
        sub.public_id = uuid.uuid4()
        sub.save(update_fields=["public_id"])


class Migration(migrations.Migration):

    dependencies = [
        ("judge", "0008_submission_running_started_at"),
    ]

    operations = [
        migrations.AddField(
            model_name="submission",
            name="public_id",
            field=models.UUIDField(null=True, editable=False),
        ),
        migrations.RunPython(populate_public_ids, migrations.RunPython.noop),
        migrations.AlterField(
            model_name="submission",
            name="public_id",
            field=models.UUIDField(default=uuid.uuid4, unique=True, editable=False),
        ),
    ]
