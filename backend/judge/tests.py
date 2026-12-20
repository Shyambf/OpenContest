from django.contrib.auth.models import User
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from django.utils import timezone
from datetime import timedelta
from rest_framework.authtoken.models import Token
from io import BytesIO
import json
import zipfile

from .models import Clarification, Contest, ContestProblem, Problem, SampleTest, Submission


class AdminApiTests(TestCase):
    def setUp(self):
        self.admin, _ = User.objects.get_or_create(
            username="admin",
            defaults={"is_staff": True, "is_superuser": True},
        )
        self.coder = User.objects.create_user("coder", password="coder123")
        self.admin_token = Token.objects.create(user=self.admin)
        self.problem = Problem.objects.create(
            slug="sum",
            name="Sum",
            difficulty="Easy",
            statement="Read two integers and print their sum.",
            input_format="a b",
            output_format="a+b",
        )
        SampleTest.objects.create(problem=self.problem, input="1 2", output="3", is_sample=True)
        self.contest = Contest.objects.create(
            id="round-test",
            title="Round Test",
            start_time=timezone.now(),
            duration_minutes=120,
            status="live",
        )
        ContestProblem.objects.create(contest=self.contest, problem=self.problem, letter="A")
        self.submission = Submission.objects.create(
            user="coder",
            contest=self.contest,
            problem=self.problem,
            language="python",
            source_code="print(3)",
            status="Pending",
        )

    def auth(self):
        return {"HTTP_AUTHORIZATION": f"Token {self.admin_token.key}"}

    def test_registration_is_disabled_by_default(self):
        config_response = self.client.get("/api/auth/config/")
        self.assertEqual(config_response.status_code, 200)
        self.assertEqual(config_response.json(), {"registrationEnabled": False})

        response = self.client.post(
            "/api/auth/register/",
            data={
                "username": "new-user",
                "email": "new@example.test",
                "password": "password123",
                "role": "participant",
            },
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 403)
        self.assertFalse(User.objects.filter(username="new-user").exists())

    def test_ensure_admin_creates_user_from_env(self):
        from django.core.management import call_command
        import os
        from unittest.mock import patch

        with patch.dict(
            os.environ,
            {
                "ADMIN_USERNAME": "envadmin",
                "ADMIN_PASSWORD": "TestEnvPassword123!",
                "ADMIN_EMAIL": "envadmin@example.test",
            },
        ):
            call_command("ensure_admin")

        admin_user = User.objects.get(username="envadmin")
        self.assertTrue(admin_user.is_staff)
        self.assertTrue(admin_user.is_superuser)
        self.assertTrue(admin_user.check_password("TestEnvPassword123!"))

        response = self.client.post(
            "/api/auth/login/",
            data={"username": "envadmin", "password": "TestEnvPassword123!"},
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["user"]["role"], "admin")

    @override_settings(ALLOW_REGISTRATION=True)
    def test_public_second_admin_registration_is_rejected(self):
        response = self.client.post(
            "/api/auth/register/",
            data={
                "username": "another-admin",
                "email": "admin@example.test",
                "password": "admin123",
                "role": "admin",
            },
            content_type="application/json",
        )

        self.assertEqual(response.status_code, 400)
        self.assertFalse(User.objects.filter(username="another-admin").exists())

    def test_languages_endpoint_includes_added_languages(self):
        response = self.client.get("/api/languages/")
        self.assertEqual(response.status_code, 200)
        ids = {item["id"] for item in response.json()}
        self.assertTrue({"cpp", "cpp20", "c", "python", "pypy3", "java", "kotlin", "csharp", "go", "nodejs", "rust"}.issubset(ids))

    def test_standings_recompute_deduplicates_users_and_updates_score(self):
        from .standings import recompute_contest_standings

        Submission.objects.create(
            user="coder",
            contest=self.contest,
            problem=self.problem,
            language="python",
            source_code="print(0)",
            status="WA",
        )
        Submission.objects.create(
            user="coder",
            contest=self.contest,
            problem=self.problem,
            language="python",
            source_code="print(3)",
            status="AC",
        )
        recompute_contest_standings(self.contest)
        rows = list(self.contest.standings.filter(handle="coder"))
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0].score, 1000)
        self.assertTrue(rows[0].problems["A"]["solved"])
        self.assertEqual(rows[0].problems["A"]["attempts"], 2)

    def test_admin_summary_returns_real_counts(self):
        response = self.client.get("/api/admin/summary/", **self.auth())

        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertEqual(payload["activeContests"], 1)
        self.assertEqual(payload["totalProblems"], 1)
        self.assertEqual(payload["registeredUsers"], 2)
        self.assertEqual(payload["totalSubmissions"], 1)
        self.assertEqual(len(payload["recentActivity"]), 1)

    def test_admin_can_override_submission_verdict(self):
        response = self.client.post(
            f"/api/submissions/{self.submission.id}/override/",
            data={"status": "AC", "time_ms": 12, "judge_output": "Manual AC"},
            content_type="application/json",
            **self.auth(),
        )

        self.assertEqual(response.status_code, 200)
        self.submission.refresh_from_db()
        self.assertEqual(self.submission.status, "AC")
        self.assertEqual(self.submission.time_ms, 12)
        self.assertEqual(self.contest.standings.count(), 1)

    def test_admin_can_update_contest_problems(self):
        second_problem = Problem.objects.create(
            slug="brackets",
            name="Brackets",
            difficulty="Medium",
            statement="Check brackets.",
            input_format="s",
            output_format="YES/NO",
        )

        response = self.client.put(
            f"/api/contests/{self.contest.id}/",
            data={
                "title": "Updated Round",
                "start_time": timezone.now().isoformat(),
                "duration_minutes": 90,
                "status": "upcoming",
                "access_type": "private",
                "allow_virtual": True,
                "problem_ids": [second_problem.id],
            },
            content_type="application/json",
            **self.auth(),
        )

        self.assertEqual(response.status_code, 200)
        self.contest.refresh_from_db()
        self.assertEqual(self.contest.title, "Updated Round")
        self.assertEqual(self.contest.access_type, "private")
        self.assertTrue(self.contest.allow_virtual)
        letters = list(ContestProblem.objects.filter(contest=self.contest).values_list("letter", "problem_id"))
        self.assertEqual(letters, [("A", second_problem.id)])

    def test_problem_archive_import_creates_problem_and_tests(self):
        archive_buffer = BytesIO()
        with zipfile.ZipFile(archive_buffer, "w") as archive:
            archive.writestr(
                "problem.json",
                json.dumps(
                    {
                        "name": "Imported Sum",
                        "slug": "imported-sum",
                        "difficulty": "Easy",
                        "tags": ["math"],
                        "statement": "Read two integers and print the sum.",
                    }
                ),
            )
            archive.writestr("data/sample/1.in", "2 5\n")
            archive.writestr("data/sample/1.ans", "7\n")
            archive.writestr("data/secret/2.in", "-1 10\n")
            archive.writestr("data/secret/2.out", "9\n")

        upload = SimpleUploadedFile("sum.zip", archive_buffer.getvalue(), content_type="application/zip")
        response = self.client.post("/api/problems/import-archive/", data={"archive": upload}, **self.auth())

        self.assertEqual(response.status_code, 201)
        payload = response.json()
        self.assertEqual(payload["testsImported"], 2)
        problem = Problem.objects.get(slug="imported-sum")
        self.assertEqual(problem.samples.count(), 2)
        self.assertEqual(problem.samples.filter(is_sample=True).count(), 1)

    def test_admin_can_generate_tests_from_python_script(self):
        response = self.client.post(
            "/api/problems/generate-tests/",
            data={
                "code": (
                    "for i in range(3):\n"
                    "    print(f'{i} {i + 1}')\n"
                    "    print('---')\n"
                    "    print(i + i + 1)\n"
                    "    if i != 2:\n"
                    "        print('===')\n"
                )
            },
            content_type="application/json",
            **self.auth(),
        )

        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertEqual(len(payload["tests"]), 3)
        self.assertEqual(payload["tests"][0], {"input": "0 1", "output": "1", "isSample": True})
        self.assertEqual(payload["tests"][2], {"input": "2 3", "output": "5", "isSample": False})

    def test_generator_requires_admin(self):
        response = self.client.post(
            "/api/problems/generate-tests/",
            data={"code": "print('1 2')\nprint('---')\nprint('3')"},
            content_type="application/json",
        )

        self.assertEqual(response.status_code, 401)

    def test_admin_can_reply_to_clarification(self):
        clarification = Clarification.objects.create(
            user="coder",
            contest=self.contest,
            problem=self.problem,
            question="Can n be zero?",
        )

        response = self.client.put(
            f"/api/clarifications/{clarification.id}/",
            data={"reply": "No, n is at least one.", "status": "replied"},
            content_type="application/json",
            **self.auth(),
        )

        self.assertEqual(response.status_code, 200)
        clarification.refresh_from_db()
        self.assertEqual(clarification.status, "replied")
        self.assertEqual(clarification.reply, "No, n is at least one.")

    def test_profile_uses_real_submissions(self):
        response = self.client.get("/api/profiles/coder/")

        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertEqual(payload["username"], "coder")
        self.assertEqual(payload["problemsSolved"], 0)
        self.assertEqual(payload["contestsAttended"], 1)
        self.assertEqual(len(payload["recentSubmissions"]), 1)

    def test_participant_question_and_admin_broadcast(self):
        coder_token = Token.objects.create(user=self.coder)
        coder_auth = {"HTTP_AUTHORIZATION": f"Token {coder_token.key}"}

        ask_res = self.client.post(
            "/api/clarifications/",
            data={"contest_id": self.contest.id, "problem_letter": "A", "question": "Input constraints?"},
            content_type="application/json",
            **coder_auth,
        )
        self.assertEqual(ask_res.status_code, 201)
        self.assertEqual(ask_res.json()["status"], "pending")

        broadcast_res = self.client.post(
            "/api/clarifications/",
            data={
                "contest_id": self.contest.id,
                "question": "Use fast I/O.",
                "reply": "Use fast I/O.",
                "status": "broadcast",
            },
            content_type="application/json",
            **self.auth(),
        )
        self.assertEqual(broadcast_res.status_code, 201)
        self.assertEqual(broadcast_res.json()["status"], "broadcast")

        list_res = self.client.get(f"/api/clarifications/?contestId={self.contest.id}", **coder_auth)
        self.assertEqual(list_res.status_code, 200)
        self.assertEqual(len(list_res.json()), 2)

    def test_submission_detail_uses_uuid_and_blocks_other_users(self):
        coder_token = Token.objects.create(user=self.coder)
        coder_auth = {"HTTP_AUTHORIZATION": f"Token {coder_token.key}"}
        other = User.objects.create_user("other", password="otherpassword")
        other_token = Token.objects.create(user=other)
        other_auth = {"HTTP_AUTHORIZATION": f"Token {other_token.key}"}
        pub = str(self.submission.public_id)

        # Unauthenticated rejected
        self.assertEqual(self.client.get(f"/api/submissions/{pub}/").status_code, 401)
        # Other participant gets 404 (cannot enumerate or read source_code)
        self.assertEqual(self.client.get(f"/api/submissions/{pub}/", **other_auth).status_code, 404)
        # Sequential integer ID URL returns 404
        self.assertEqual(self.client.get(f"/api/submissions/{self.submission.id}/", **coder_auth).status_code, 404)
        # Owner gets 200 with full code and publicId
        owner_res = self.client.get(f"/api/submissions/{pub}/", **coder_auth)
        self.assertEqual(owner_res.status_code, 200)
        self.assertEqual(owner_res.json()["publicId"], pub)
        self.assertEqual(owner_res.json()["source_code"], "print(3)")
        # Admin gets 200
        self.assertEqual(self.client.get(f"/api/submissions/{pub}/", **self.auth()).status_code, 200)

    def test_profile_hides_source_code_and_output_from_other_users(self):
        other = User.objects.create_user("viewer", password="viewerpassword")
        other_token = Token.objects.create(user=other)
        other_auth = {"HTTP_AUTHORIZATION": f"Token {other_token.key}"}
        coder_token = Token.objects.create(user=self.coder)
        coder_auth = {"HTTP_AUTHORIZATION": f"Token {coder_token.key}"}

        # Public/other user cannot see source_code, judge_output, or sequential id
        for headers in ({}, other_auth):
            res = self.client.get("/api/profiles/coder/", **headers)
            self.assertEqual(res.status_code, 200)
            row = res.json()["recentSubmissions"][0]
            self.assertNotIn("source_code", row)
            self.assertNotIn("judge_output", row)
            self.assertNotIn("id", row)
            self.assertIn("publicId", row)

        # Owner CAN see source_code
        owner_res = self.client.get("/api/profiles/coder/", **coder_auth)
        self.assertEqual(owner_res.status_code, 200)
        self.assertIn("source_code", owner_res.json()["recentSubmissions"][0])

    def test_submissions_mine_filter_restricts_even_admin(self):
        Submission.objects.create(
            user="admin",
            contest=self.contest,
            problem=self.problem,
            language="python",
            source_code="print(3)",
            status="AC",
        )
        res = self.client.get("/api/submissions/?mine=1", **self.auth())
        self.assertEqual(res.status_code, 200)
        items = res.json()
        self.assertEqual(len(items), 1)
        self.assertEqual(items[0]["user"], "admin")
        self.assertNotIn("source_code", items[0])

        coder_token = Token.objects.create(user=self.coder)
        coder_res = self.client.get("/api/submissions/", HTTP_AUTHORIZATION=f"Token {coder_token.key}")
        self.assertEqual(coder_res.status_code, 200)
        coder_items = coder_res.json()
        self.assertEqual(len(coder_items), 1)
        self.assertEqual(coder_items[0]["user"], "coder")
        self.assertNotIn("source_code", coder_items[0])

    def test_contests_auto_open_and_close_by_time(self):
        now = timezone.now()
        coder_token = Token.objects.create(user=self.coder)
        coder_auth = {"HTTP_AUTHORIZATION": f"Token {coder_token.key}"}

        # Upcoming contest whose start_time passed -> opens to live
        due_open = Contest.objects.create(
            id="auto-open",
            title="Auto Open",
            start_time=now - timedelta(minutes=5),
            duration_minutes=60,
            status="upcoming",
        )
        ContestProblem.objects.create(contest=due_open, problem=self.problem, letter="A")

        # Live contest whose end_time passed -> closes to finished
        due_close = Contest.objects.create(
            id="auto-close",
            title="Auto Close",
            start_time=now - timedelta(minutes=120),
            duration_minutes=60,
            status="live",
        )
        ContestProblem.objects.create(contest=due_close, problem=self.problem, letter="A")

        # Upcoming contest already past end_time -> goes directly to finished
        missed = Contest.objects.create(
            id="auto-missed",
            title="Auto Missed",
            start_time=now - timedelta(minutes=180),
            duration_minutes=30,
            status="upcoming",
        )

        # Future upcoming contest -> stays upcoming
        future = Contest.objects.create(
            id="auto-future",
            title="Auto Future",
            start_time=now + timedelta(minutes=30),
            duration_minutes=60,
            status="upcoming",
        )
        ContestProblem.objects.create(contest=future, problem=self.problem, letter="A")

        # Manually finished contest before end_time -> stays finished
        manual_closed = Contest.objects.create(
            id="manual-closed",
            title="Manual Closed",
            start_time=now - timedelta(minutes=5),
            duration_minutes=60,
            status="finished",
        )

        # Gym contest past duration -> untouched
        gym = Contest.objects.create(
            id="gym-forever",
            title="Gym",
            start_time=now - timedelta(days=5),
            duration_minutes=60,
            status="live",
            is_gym=True,
        )

        res = self.client.get("/api/contests/")
        self.assertEqual(res.status_code, 200)
        statuses = {item["id"]: item["status"] for item in res.json()}
        self.assertEqual(statuses["auto-open"], "live")
        self.assertEqual(statuses["auto-close"], "finished")
        self.assertEqual(statuses["auto-missed"], "finished")
        self.assertEqual(statuses["auto-future"], "upcoming")
        self.assertEqual(statuses["manual-closed"], "finished")

        gym.refresh_from_db()
        self.assertEqual(gym.status, "live")

        # Future contest blocks participant from viewing problems and submitting
        self.assertEqual(self.client.get(f"/api/contests/{future.id}/problems/", **coder_auth).status_code, 403)
        # Newly opened contest allows participant to view problems
        self.assertEqual(self.client.get(f"/api/contests/{due_open.id}/problems/", **coder_auth).status_code, 200)
        # Closed contest rejects new participant submission
        sub_res = self.client.post(
            "/api/submissions/",
            data={
                "contest_id": due_close.id,
                "problem_letter": "A",
                "language": "python",
                "source_code": "print(3)",
            },
            content_type="application/json",
            **coder_auth,
        )
        self.assertEqual(sub_res.status_code, 400)

    def test_standings_and_problems_sync_single_contest(self):
        now = timezone.now()
        due_open = Contest.objects.create(
            id="open-via-prob",
            title="Open Via Problems",
            start_time=now - timedelta(minutes=1),
            duration_minutes=60,
            status="upcoming",
        )
        ContestProblem.objects.create(contest=due_open, problem=self.problem, letter="A")
        coder_token = Token.objects.create(user=self.coder)
        res_prob = self.client.get(
            f"/api/contests/{due_open.id}/problems/",
            HTTP_AUTHORIZATION=f"Token {coder_token.key}",
        )
        self.assertEqual(res_prob.status_code, 200)
        due_open.refresh_from_db()
        self.assertEqual(due_open.status, "live")

        due_close = Contest.objects.create(
            id="close-via-standings",
            title="Close Via Standings",
            start_time=now - timedelta(minutes=90),
            duration_minutes=60,
            status="live",
        )
        res_st = self.client.get(f"/api/contests/{due_close.id}/standings/")
        self.assertEqual(res_st.status_code, 200)
        self.assertEqual(res_st.json()["status"], "finished")
        due_close.refresh_from_db()
        self.assertEqual(due_close.status, "finished")
