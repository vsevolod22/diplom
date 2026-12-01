# TASK53 bounded native picker smoke

No mocks. Origin http://127.0.0.1:8081. One fresh own account, credentials/cookies RAM only. No private screenshots, trace, storage state or raw auth responses. Scan/provider POST hard-denied. Task left open.

```json
{
  "deployment": "deploy-6f72e3683d0b0c16e725e9fe91425e03",
  "syntheticResponses": false,
  "cases": {
    "register-own-account": {
      "result": "PASS",
      "status": 201,
      "credentialsPersisted": false
    },
    "1280:nginx-repository-tags": {
      "result": "PASS",
      "qEmpty": true,
      "actualTags": 12,
      "eligibility": {
        "status": 200,
        "eligible": true,
        "reason": "READY",
        "target": "registry-1.docker.io/library/nginx:stable-trixie"
      },
      "overflowPx": 0
    },
    "1280:one-next-page": {
      "result": "PASS",
      "status": 200,
      "pages": 2,
      "loaded": 24
    },
    "filter:alpine": {
      "result": "PASS",
      "sentCasePreserved": true,
      "status": 200,
      "returned": 12,
      "tags": [
        "stable-alpine3.24-perl",
        "stable-alpine-perl",
        "mainline-alpine3.24-perl"
      ]
    },
    "filter:Alpine": {
      "result": "PASS",
      "sentCasePreserved": true,
      "status": 200,
      "returned": 0,
      "tags": []
    },
    "1280:namespace-repository": {
      "result": "PASS",
      "repository": "nginx/nginx-ingress",
      "status": 200,
      "actualTags": 12,
      "overflowPx": 0
    },
    "1280:shorthand": {
      "result": "PASS",
      "status": 200,
      "reason": "READY",
      "overflowPx": 0
    },
    "1280:six-presets": {
      "result": "PASS",
      "results": [
        {
          "label": "Alpine 3.16 · точная сборка",
          "status": 200,
          "eligible": true,
          "reason": "READY"
        },
        {
          "label": "nginx 1.24-alpine",
          "status": 200,
          "eligible": true,
          "reason": "READY"
        },
        {
          "label": "Node 18-alpine",
          "status": 200,
          "eligible": true,
          "reason": "READY"
        },
        {
          "label": "Python 3.10-alpine",
          "status": 200,
          "eligible": true,
          "reason": "READY"
        },
        {
          "label": "Redis 6.2-alpine",
          "status": 200,
          "eligible": true,
          "reason": "READY"
        },
        {
          "label": "PostgreSQL 13-alpine",
          "status": 200,
          "eligible": true,
          "reason": "READY"
        }
      ],
      "overflowPx": 0
    },
    "375:nginx-repository-tags": {
      "result": "PASS",
      "qEmpty": true,
      "actualTags": 12,
      "eligibility": {
        "status": 200,
        "eligible": true,
        "reason": "READY",
        "target": "registry-1.docker.io/library/nginx:stable-trixie"
      },
      "overflowPx": 0
    },
    "375:namespace-repository": {
      "result": "PASS",
      "repository": "nginx/nginx-ingress",
      "status": 200,
      "actualTags": 12,
      "overflowPx": 0
    },
    "375:shorthand": {
      "result": "PASS",
      "status": 200,
      "reason": "READY",
      "overflowPx": 0
    },
    "375:six-presets": {
      "result": "PASS",
      "results": [
        {
          "label": "Alpine 3.16 · точная сборка",
          "status": 200,
          "eligible": true,
          "reason": "READY"
        },
        {
          "label": "nginx 1.24-alpine",
          "status": 200,
          "eligible": true,
          "reason": "READY"
        },
        {
          "label": "Node 18-alpine",
          "status": 200,
          "eligible": true,
          "reason": "READY"
        },
        {
          "label": "Python 3.10-alpine",
          "status": 200,
          "eligible": true,
          "reason": "READY"
        },
        {
          "label": "Redis 6.2-alpine",
          "status": 200,
          "eligible": true,
          "reason": "READY"
        },
        {
          "label": "PostgreSQL 13-alpine",
          "status": 200,
          "eligible": true,
          "reason": "READY"
        }
      ],
      "overflowPx": 0
    }
  },
  "http": {
    "POST /api/v1/auth/register 201": 1,
    "GET /api/v1/auth/me 200": 4,
    "GET /api/v1/browser/runtime/capabilities 404": 2,
    "GET /api/v1/browser/runtime/targets 404": 2,
    "GET /api/v1/browser/runtime/captures 404": 2,
    "GET /api/v1/browser/scans/images 200": 11,
    "POST /api/v1/browser/scans/images/eligibility 200": 16
  },
  "blocked": [],
  "pageErrors": 0,
  "scanPOST": 0,
  "providerPOST": 0,
  "closed": true,
  "elapsedMs": 86287
}
```
