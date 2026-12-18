"""Safe mail diagnostics. Raw SMTP replies can include addresses and message data."""
import smtplib
import socket
import ssl


def delivery_failure(exc):
    code = getattr(exc, "smtp_code", None)
    if isinstance(exc, smtplib.SMTPAuthenticationError):
        reason = "SMTP sign-in rejected. Check the sender address and its App Password."
    elif isinstance(exc, smtplib.SMTPRecipientsRefused):
        reason = "Recipient rejected by the mail server."
    elif isinstance(exc, smtplib.SMTPSenderRefused):
        reason = "Sender rejected. Check DEFAULT_FROM_EMAIL and sender permissions."
    elif isinstance(exc, smtplib.SMTPDataError):
        reason = "Mail server rejected the message. Check sending limits and provider policy."
    elif isinstance(exc, ssl.SSLCertVerificationError):
        reason = "Certificate verification failed. Check the system clock and trusted certificates."
    elif isinstance(exc, (ssl.SSLError, smtplib.SMTPNotSupportedError)):
        reason = "TLS negotiation failed. Check the mail server and port."
    elif isinstance(exc, socket.gaierror):
        reason = "Could not resolve EMAIL_HOST. Check DNS and the server name."
    elif isinstance(exc, TimeoutError):
        reason = "SMTP timed out. Check network access to the configured port."
    elif isinstance(exc, (ConnectionError, smtplib.SMTPServerDisconnected)):
        reason = "SMTP connection refused or interrupted. Check the network and port."
    elif isinstance(exc, ValueError):
        reason = "Invalid mail configuration or message header. Check sender settings."
    else:
        reason = "Email delivery failed. Check the SMTP configuration and network."
    return f"SMTP {code}. {reason}" if isinstance(code, int) else reason
