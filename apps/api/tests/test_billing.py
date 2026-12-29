from app.services import billing


def test_signature_rejects_missing_secret_and_junk():
    assert not billing.valid_signature("ts=1;h1=abc", b"{}")
    assert not billing.valid_signature("", b"{}")


def test_workspaces_get_different_signatures():
    assert billing.sign_organization(1) != billing.sign_organization(2)


def test_no_subscription_means_free():
    assert billing.current_plan(None) == "free"
