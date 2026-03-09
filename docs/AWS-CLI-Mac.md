# AWS CLI no Mac — Instalação e configuração

## Instalação

O AWS CLI já foi instalado via Homebrew:

```bash
brew install awscli
```

Versão instalada: **aws-cli 2.33.x** (confirme com `aws --version`).

---

## Configuração (primeira vez)

No terminal, rode:

```bash
aws configure
```

O comando vai pedir:

| Campo | O que colocar |
|-------|-------------------------------|
| **AWS Access Key ID** | Access Key de um usuário IAM (não use a conta root). |
| **AWS Secret Access Key** | Secret da mesma Access Key. |
| **Default region name** | Região padrão, ex: `us-east-1` ou `sa-east-1`. |
| **Default output format** | `json` (recomendado) ou `table`, `text`, `yaml`. |

As credenciais ficam em `~/.aws/credentials` e a região em `~/.aws/config`.

### Onde pegar Access Key e Secret

1. Console AWS → **IAM** → **Users** → seu usuário (ou crie um).
2. Aba **Security credentials** → **Create access key**.
3. Escolha **Command Line Interface (CLI)** → Next → Create access key.
4. Copie o **Access key ID** e o **Secret access key** (o secret só aparece uma vez).

---

## Testar

```bash
aws sts get-caller-identity
```

Se retornar seu Account ID e User ARN, está configurado.

---

## Múltiplos perfis (opcional)

Para usar mais de uma conta ou usuário:

```bash
aws configure --profile nome-do-perfil
```

Usar em um comando:

```bash
aws s3 ls --profile nome-do-perfil
```

Ou definir variável de ambiente:

```bash
export AWS_PROFILE=nome-do-perfil
```
