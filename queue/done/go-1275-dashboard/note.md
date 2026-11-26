Fact (Go release dashboard, state at Wed 25 Nov 2026 20:15 UTC): the Go1.27.5 milestone already counts 15 backport issues waiting for the next 1.27 minor release, several with cherry-pick CLs attached. Go 1.27.4 was released on 10 Nov 2026, so these are the fixes queued since then.

Source: dev.golang.org/release, the Go team's release dashboard, which lists the issues in each upcoming minor-release milestone (Go1.26.12: 13, Go1.27.5: 15, Go1.28, Go1.29). Read 26 Nov 2026.

Issues in Go1.27.5 include:
- "cmd/go: go1.27.4 rejects Rust static libraries in #cgo LDFLAGS" [1.27 backport], CL 864665: a regression introduced by 1.27.4 itself.
- "net/http: quadratic HTTP/2 server CPU usage when a handler declares many trailers" [1.27 backport].
- "x/net/idna, net/http: Punycode encoding happens after length checks, enabling excessive HTTP client CPU usage" [1.27 backport].
- "net/http: HTTPS proxy HTTP/2 connection can be pooled under target authority" [1.27 backport], CL 865664.
- "runtime: windows/amd64 exception recovery can write below a goroutine stack and corrupt the Go heap" [1.27 backport].
- compiler miscompiles on amd64/386, ppc64, mips and loong64 [1.27 backport].
The same fixes sit in Go1.26.12, so the two minor releases would ship together, as in every release this cycle.

Why it matters: the market resolves YES if go.dev/doc/devel/release lists go1.27.5 with a release date by 8 Dec 2026 23:59 UTC. A full milestone with a regression from the previous point release and denial-of-service fixes is the condition under which the Go team cuts its regular monthly minor release.

Release timing so far (go.dev release history and golang-announce):
- 1.27 line in 2026: go1.27.1 on 1 Sep, go1.27.2 on 8 Oct, go1.27.3 on 19 Oct, go1.27.4 on 10 Nov (Tuesday). A 28-day gap from 10 Nov lands on Tue 8 Dec; the usual first-week slot is Tue 1 to Thu 3 Dec.
- Previous Decembers on the same page: go1.19.4 on 2022-12-06, go1.21.5 on 2023-12-05, go1.23.4 on 2024-12-03, go1.25.5 on 2025-12-02. In each of the last four years the December minor release came out by 6 December.

Data limits: the dashboard gives no release date. Releases with PRIVATE security fixes are pre-announced on golang-announce about three business days ahead; none for Go 1.27.5 was visible on 26 Nov. A release on 9 Dec or later would not count.
