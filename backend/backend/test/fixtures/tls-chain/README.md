# Test-only certificates

A root, an intermediate and a site certificate (CN=localhost, 127.0.0.1) made for test/tls-chain.test.js.
They are used only by that test, which runs servers on 127.0.0.1. The root and intermediate private keys
were deleted after signing; leaf.key belongs to the test site certificate and secures nothing. Never
install these as trusted anywhere.
