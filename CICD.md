# CI/CD

Push to `main` -> backend and frontend tests -> Docker build and smoke test -> deploy to the server.
Pull requests run the first two steps only. If a step fails, nothing after it runs.

## On the server

    ~/wow-crm-cicd/
      repo/        clone of this repository (do not edit by hand)
      .env         production settings, never in Git
      deploy.sh    copy of deploy/deploy.sh
      backups/     database backup made before each deploy (newest 10)

If you change `deploy/deploy.sh`, copy it to the server again.

## GitHub secrets (repository -> Settings -> Secrets and variables -> Actions)

| Name              | Value |
|-------------------|-------|
| `SSH_HOST`        | server IP |
| `SSH_USER`        | server user |
| `SSH_KEY`         | private deploy key |
| `SSH_KNOWN_HOSTS` | server host key line |

The matching public key in `~/.ssh/authorized_keys` starts with
`restrict,command="/home/<user>/wow-crm-cicd/deploy.sh"`, so it can deploy and nothing else.

## Daily use

    python backend/manage.py test crm      # before pushing
    npm test --prefix frontend             # before pushing
    git add -A && git commit -m "message" && git push

Watch the run under the repository's **Actions** tab. To undo a bad release, `git revert` it and push.
