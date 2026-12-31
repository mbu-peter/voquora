def test_pasted_address_is_cleaned_and_install_is_detected(make_client):
    client = make_client("a@example.com")
    site = client.post("/api/v1/websites", json={"name": "Shop", "domain": "https://WWW.Example.com:443/about?x=1"}).json()
    assert site["domain"] == "example.com" and site["last_seen_at"] is None

    url = f"/api/v1/public/websites/{site['tracking_key']}/widgets"
    assert client.get(url, headers={"Origin": "https://other.test"}).status_code == 403
    assert client.get("/api/v1/websites").json()[0]["blocked_host"] == "other.test"
    assert client.get(url, headers={"Origin": "https://www.example.com"}).status_code == 200
    after = client.get("/api/v1/websites").json()[0]
    assert after["last_seen_at"] and after["blocked_host"] is None
