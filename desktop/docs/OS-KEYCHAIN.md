# OS keychain: integrated, native persistence acceptance blocked

Explicit request-auth save/load/delete via java-keyring1.0.4. UI asks for exact action approval;no automatic access/listing/probing. Manual basic/bearer/APIkey/JWT/Digest/SigV4 main secret only. No OAuth/provider/header/environment credentials or AWS session token storage.2400encoded-byte bound. LiteralURL/protocol/authmetadata binding and project/request account hash. Changed destination/auth refuses load and laterSend. Secret loads into Java session only,never interface. Delete leaves current session unchanged. No fallback file.

Local tests use a clearly named in-memory test adapter to verify save/load/delete/isolated binding/invalidentry/bounds/secret-return/sendguard. Actual UI native load attempted and returned unavailable/locked/accessdenied in this environment. No successful native persist/read/delete proof. This is PARTIAL,not an accepted working cross-platform keychain feature.

Native protection depends on platform,app identity/signing,packaging,user account and credential service. It is not an OS isolation guarantee. Dependency security notes: https://github.com/javakeyring/java-keyring . Versioned source API checked at https://repo.maven.apache.org/maven2/com/github/javakeyring/java-keyring/1.0.4/java-keyring-1.0.4-sources.jar . Java bundled-runtime module set expanded from jdeps output for native dependency needs. Actual Mac/Windows packaged acceptance remains open.

214+ tests are not evidence native storage works. No user credential used in validation. Review modal and unavailable-state pixels inspected after moving action review out of cramped request panel into a modal.

Active-build correction after089: removed the unaccepted native integration from active source/runtime/UI before preparing the next user-ready feature. SeparatePRIVATEpartial089archive retains that work. OSkeychain is therefore missing/unaccepted in current active build,not silently experimental in delivered source. The backup-history manifest for089 documents the isolated partial code.
