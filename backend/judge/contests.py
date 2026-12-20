from datetime import timedelta

from django.utils import timezone

from .models import Contest


def _target_contest_status(contest, now):
    if contest.is_gym:
        return contest.status

    end_time = (
        contest.start_time + timedelta(minutes=contest.duration_minutes)
        if contest.duration_minutes
        else None
    )

    if contest.status == "upcoming" and now >= contest.start_time:
        if end_time is not None and now >= end_time:
            return "finished"
        return "live"

    if contest.status == "live" and end_time is not None and now >= end_time:
        return "finished"

    return contest.status


def sync_contest_status(contest, now=None):
    """Sync a single non-gym contest status with start_time and duration_minutes."""
    if contest.is_gym:
        return contest
    if now is None:
        now = timezone.now()

    target = _target_contest_status(contest, now)
    if target != contest.status:
        Contest.objects.filter(id=contest.id, status=contest.status).update(status=target)
        contest.status = target
    return contest


def sync_contest_statuses(now=None):
    """Sync all non-gym contests whose scheduled start or end time has passed."""
    if now is None:
        now = timezone.now()

    changed = 0
    candidates = Contest.objects.filter(is_gym=False, status__in=["upcoming", "live"])
    for contest in candidates:
        old_status = contest.status
        target = _target_contest_status(contest, now)
        if target != old_status:
            changed += Contest.objects.filter(id=contest.id, status=old_status).update(status=target)
    return changed
