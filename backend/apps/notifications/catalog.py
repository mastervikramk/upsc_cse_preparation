"""The eleven templates share a layout and a single source of copy for text and HTML."""
from dataclasses import dataclass

from django.conf import settings
from django.template.loader import render_to_string
from django.utils import timezone


@dataclass(frozen=True)
class Template:
    subject: str
    preview: str
    heading: str
    body: str
    action: str = ""
    destination: str = ""


TEMPLATES = {
    "signup_code": Template(
        "Verify your email for UPSC Prep", "Your account verification code expires in 10 minutes.",
        "Verify your email", "Enter this code in UPSC Prep to finish creating your study profile."),
    "reset_code": Template(
        "Reset your UPSC Prep password", "Use this code to choose a new password.",
        "Forgot your password?", "Enter this code on the password reset screen. Your study progress will stay safe."),
    "change_code": Template(
        "Verify your password change", "Confirm the change from your account settings.",
        "Confirm your password change", "Enter this code in Account Security in the same browser that requested it."),
    "welcome": Template(
        "Welcome to UPSC Prep", "Your study workspace is ready.",
        "Welcome", "Your study workspace is ready. Here are three ways to get started.",
        "Open my study workspace", "#Home"),
    "new_browser": Template(
        "New sign-in to your UPSC Prep account", "Check the browser and time of this sign-in.",
        "New sign-in detected", "We noticed a sign-in from a browser we haven’t seen before.",
        "Secure my account", "#Security"),
    "reset_complete": Template(
        "Your password has been reset", "All your devices have been signed out.",
        "Password reset complete", "You can now sign in with your new password. Your notes and progress are unchanged.",
        "Review account security", "#Security"),
    "change_complete": Template(
        "Your password has been changed", "All your devices have been signed out.",
        "Password changed", "You changed your password in Account Security. Please sign in again on your devices.",
        "Review account security", "#Security"),
    "invoice.issued": Template(
        "Your UPSC Prep invoice", "Your invoice is attached as a PDF.",
        "Your invoice is ready", "Please keep the attached invoice for your records."),
    "payment.succeeded": Template(
        "Payment received — UPSC Prep", "Your payment was successful.",
        "Payment received", "Thank you. We’ve received your payment for UPSC Prep."),
    "payment.failed": Template(
        "Your payment could not be completed", "Please check the payment details.",
        "Payment unsuccessful", "We couldn’t complete this payment. Check its status before trying again. "
        "If you see a debit, contact support with the reference below."),
    "refund.completed": Template(
        "Your refund has been processed", "Your refund details are enclosed.",
        "Refund processed", "We’ve processed your refund. Your bank may take additional time to show the credit."),
}
OTP = {"signup_code", "reset_code", "change_code"}
BILLING = {"invoice.issued", "payment.succeeded", "payment.failed", "refund.completed"}
SECURITY = {"reset_complete", "change_complete", "new_browser"}


def render(kind, *, name="", code="", timestamp=None, details=(), attachment=False, preview=False):
    template = TEMPLATES[kind]
    origin = "https://example.org" if preview else settings.MAIL_ORIGIN
    support = "support@example.org" if preview else settings.MAIL_SUPPORT
    prefix = "[DEV] " if settings.DEBUG and not preview else ""
    heading = template.heading
    if kind == "welcome":
        heading += (", " + name if name else "") + "!"
    context = {
        "template": template, "kind": kind, "heading": heading, "code": code,
        "security": kind in SECURITY, "billing": kind in BILLING,
        "date": timezone.localtime(timestamp or timezone.now()).strftime("%d %B %Y · %I:%M %p IST"),
        "support": support, "url": origin + "/" + template.destination,
        "details": details, "attachment": attachment,
        "warning": "Never share this code. Our team will never ask for it.",
        "safety": "If this wasn’t you, reset your password and sign out everywhere in Account Security.",
        "steps": ("Explore your syllabus", "Practise previous year questions", "Track your preparation"),
    }
    return (prefix + template.subject,
            render_to_string("notifications/message.txt", context).strip(),
            render_to_string("notifications/message.html", context))
