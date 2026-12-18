from datetime import datetime, timedelta, timezone as dt_timezone
import os
import random
import string

from django.contrib.auth.models import User
from django.core.management.base import BaseCommand

from judge.models import Clarification, Contest, ContestProblem, ContestRegistration, Problem, SampleTest, Submission


class Command(BaseCommand):
    help = "Seed starter test contest and 5 problems."

    def add_arguments(self, parser):
        parser.add_argument(
            "--reset",
            action="store_true",
            help="Delete existing contest data and non-admin users before seeding.",
        )

    def handle(self, *args, **options):
        if options["reset"]:
            Clarification.objects.all().delete()
            Submission.objects.all().delete()
            Contest.objects.all().delete()
            Problem.objects.all().delete()
            User.objects.exclude(username="admin").delete()

        self._ensure_users()
        problems = self._ensure_problems()
        contests = self._ensure_contests(problems)
        self._ensure_registrations(contests)

        self.stdout.write(self.style.SUCCESS("Seed data is ready."))

    def _ensure_users(self):
        admin_username = os.getenv("ADMIN_USERNAME", "admin").strip() or "admin"
        admin_password = os.getenv("ADMIN_PASSWORD", "")
        user, created = User.objects.get_or_create(
            username=admin_username,
            defaults={"email": os.getenv("ADMIN_EMAIL", "admin@opencontest.local")},
        )
        user.is_staff = True
        user.is_superuser = True
        if admin_password:
            user.set_password(admin_password)
        elif created:
            user.set_unusable_password()
        user.save()

    def _ensure_problems(self):
        rng = random.Random(42)
        alphabet = string.ascii_letters + string.digits

        def pad_tests(base, target_count, make_case):
            tests = list(base)
            while len(tests) < target_count:
                inp, out = make_case(len(tests))
                tests.append((inp, out, False))
            return tests

        def rand_str(length):
            return "".join(rng.choice(alphabet) for _ in range(length))

        a_plus_b_tests = pad_tests(
            [
                ("2 3\n", "5\n", True),
                ("-5 10\n", "5\n", True),
                ("0 0\n", "0\n", False),
                ("1000000000 1000000000\n", "2000000000\n", False),
                ("-1000000000 -1000000000\n", "-2000000000\n", False),
            ],
            50,
            lambda _i: (lambda a, b: (f"{a} {b}\n", f"{a + b}\n"))(
                rng.randint(-10**9, 10**9), rng.randint(-10**9, 10**9)
            ),
        )

        max_of_two_tests = pad_tests(
            [
                ("4 9\n", "9\n", True),
                ("-3 -7\n", "-3\n", True),
                ("5 5\n", "5\n", False),
                ("0 -1\n", "0\n", False),
                ("-1000000000 1000000000\n", "1000000000\n", False),
            ],
            50,
            lambda _i: (lambda a, b: (f"{a} {b}\n", f"{max(a, b)}\n"))(
                rng.randint(-10**9, 10**9), rng.randint(-10**9, 10**9)
            ),
        )

        even_or_odd_tests = pad_tests(
            [
                ("4\n", "YES\n", True),
                ("7\n", "NO\n", True),
                ("0\n", "YES\n", False),
                ("-2\n", "YES\n", False),
                ("-999999999\n", "NO\n", False),
            ],
            50,
            lambda i: (lambda n: (f"{n}\n", "YES\n" if n % 2 == 0 else "NO\n"))(
                (rng.randint(-5 * 10**8, 5 * 10**8) * 2) + (i % 2)
            ),
        )

        string_length_tests = pad_tests(
            [
                ("hello\n", "5\n", True),
                ("OpenContest\n", "11\n", True),
                ("a\n", "1\n", False),
                ("x" * 1000 + "\n", "1000\n", False),
                ("1234567890\n", "10\n", False),
            ],
            50,
            lambda i: (lambda s: (f"{s}\n", f"{len(s)}\n"))(
                rand_str(1 + (i * 21) % 1000)
            ),
        )

        reverse_string_tests = pad_tests(
            [
                ("abc\n", "cba\n", True),
                ("contest\n", "tsetnoc\n", True),
                ("a\n", "a\n", False),
                ("racecar\n", "racecar\n", False),
                ("12345\n", "54321\n", False),
            ],
            50,
            lambda i: (lambda s: (f"{s}\n", f"{s[::-1]}\n"))(
                rand_str(1 + (i * 21) % 1000)
            ),
        )

        definitions = [
            {
                "slug": "a-plus-b",
                "name": "A + B",
                "difficulty": "Easy",
                "tags": ["math", "implementation"],
                "statement": "Given two integers a and b, print their sum a + b.",
                "input_format": "A single line containing two integers a and b (-10^9 <= a, b <= 10^9).",
                "output_format": "Print one integer: a + b.",
                "samples": a_plus_b_tests,
            },
            {
                "slug": "max-of-two",
                "name": "Maximum of Two",
                "difficulty": "Easy",
                "tags": ["math", "implementation"],
                "statement": "Given two integers a and b, print the larger of the two numbers.",
                "input_format": "A single line containing two integers a and b (-10^9 <= a, b <= 10^9).",
                "output_format": "Print one integer: max(a, b).",
                "samples": max_of_two_tests,
            },
            {
                "slug": "even-or-odd",
                "name": "Even or Odd",
                "difficulty": "Easy",
                "tags": ["math", "implementation"],
                "statement": "Given an integer n, determine whether it is even. Print YES if n is even, or NO if n is odd.",
                "input_format": "A single line containing one integer n (-10^9 <= n <= 10^9).",
                "output_format": "Print YES or NO.",
                "samples": even_or_odd_tests,
            },
            {
                "slug": "string-length",
                "name": "String Length",
                "difficulty": "Easy",
                "tags": ["strings"],
                "statement": "Given a non-empty string s without spaces, print the number of characters in s.",
                "input_format": "A single line containing string s (1 <= |s| <= 1000).",
                "output_format": "Print one integer: the length of s.",
                "samples": string_length_tests,
            },
            {
                "slug": "reverse-string",
                "name": "Reverse String",
                "difficulty": "Easy",
                "tags": ["strings"],
                "statement": "Given a non-empty string s without spaces, print s reversed.",
                "input_format": "A single line containing string s (1 <= |s| <= 1000).",
                "output_format": "Print the reversed string.",
                "samples": reverse_string_tests,
            },
        ]

        result = {}
        for item in definitions:
            samples = item.pop("samples")
            defaults = {
                "name": item["name"],
                "difficulty": item["difficulty"],
                "tags": item["tags"],
                "statement": item["statement"],
                "input_format": item["input_format"],
                "output_format": item["output_format"],
                "note": item.get("note", ""),
                "checker_type": item.get("checker_type", "standard"),
                "checker_code": item.get("checker_code", ""),
                "checker_language": item.get("checker_language", "python"),
                "time_limit_ms": item.get("time_limit_ms", 1000),
                "memory_limit_mb": item.get("memory_limit_mb", 256),
            }
            problem, _ = Problem.objects.update_or_create(slug=item["slug"], defaults=defaults)
            problem.samples.all().delete()
            SampleTest.objects.bulk_create(
                [
                    SampleTest(problem=problem, input=test_input, output=test_output, is_sample=is_sample)
                    for test_input, test_output, is_sample in samples
                ]
            )
            result[item["slug"]] = problem
        return result

    def _ensure_contests(self, problems):
        test_contest_start = datetime(2026, 12, 18, 5, 0, tzinfo=dt_timezone(timedelta(hours=3)))
        test_contest_end = datetime(2026, 12, 20, 18, 0, tzinfo=dt_timezone(timedelta(hours=3)))
        specs = [
            {
                "id": "test-contest",
                "title": "Test Contest (Warmup)",
                "start_time": test_contest_start,
                "duration_minutes": int((test_contest_end - test_contest_start).total_seconds() // 60),
                "status": "live",
                "allow_virtual": True,
                "problem_slugs": [
                    "a-plus-b",
                    "max-of-two",
                    "even-or-odd",
                    "string-length",
                    "reverse-string",
                ],
            },
        ]

        contests = {}
        for spec in specs:
            problem_slugs = spec.pop("problem_slugs")
            contest, _ = Contest.objects.update_or_create(
                id=spec["id"],
                defaults={
                    "title": spec["title"],
                    "start_time": spec["start_time"],
                    "duration_minutes": spec["duration_minutes"],
                    "status": spec["status"],
                    "access_type": spec.get("access_type", "public"),
                    "allow_virtual": spec.get("allow_virtual", False),
                    "is_gym": spec.get("is_gym", False),
                    "author": spec.get("author", ""),
                    "difficulty": spec.get("difficulty", ""),
                    "solved_by": 0,
                },
            )
            ContestProblem.objects.filter(contest=contest).delete()
            for index, slug in enumerate(problem_slugs):
                ContestProblem.objects.create(
                    contest=contest,
                    problem=problems[slug],
                    letter=chr(65 + index),
                    points=1000,
                )
            contests[contest.id] = contest
        return contests

    def _ensure_registrations(self, contests):
        contest = contests["test-contest"]
        for handle in ("admin", "kirill"):
            ContestRegistration.objects.get_or_create(contest=contest, username=handle)
        contest.participants = contest.registrations.count()
        contest.save(update_fields=["participants"])
