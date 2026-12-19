# Taxi Report

Relatórios de fecho de turno para uma frota de táxis. Páginas estáticas em HTML e JavaScript, sem servidor aplicacional nem base de dados.

- **Motorista** (`index.html`): preenche o formulário no telemóvel e envia-o como texto por WhatsApp, email ou outra aplicação. Depois da primeira visita, abre sem rede.
- **Gestor** (`gestor.html`): cola as mensagens recebidas, grava-as em ficheiros TOML numa pasta sua e consulta relatórios, alertas e Excel.

## Experimentar

```
npm start
```

Precisa de Node 20.11 ou superior. Não há nada a instalar.

- Gestor: <http://localhost:8000/gestor.html?demo>
- Motorista: <http://localhost:8000/?demo>

A demonstração usa dados fictícios guardados no browser, sem tocar em nenhuma pasta.

## Pôr a funcionar

1. **Publicar.** Os telemóveis precisam de um endereço `https://`. O ficheiro `.github/workflows/pages.yml` publica no GitHub Pages a cada push para `main` (ativar em *Settings > Pages > Source: GitHub Actions*). Serve qualquer outro alojamento estático. Só a aplicação é publicada; os dados ficam no computador do gestor.
2. **Escolher a pasta de dados.** Abrir `gestor.html` no Chrome ou Edge e escolher uma pasta, que pode estar vazia.
3. **Preencher a frota.** No separador *Frota*: táxis, motoristas com a percentagem, contactos e endereço público.
4. **Enviar a cada motorista o seu link** (botão *Link…*). O link configura o telemóvel.

## Uso diário

1. O motorista preenche e envia. Pode pôr os valores iniciais no começo do turno e o resto no fim.
2. O gestor copia as mensagens do WhatsApp Web ou do email e cola-as em *Importar*. Pode colar a conversa inteira, ou abrir uma conversa exportada em `.txt`: só os relatórios são lidos e os já importados são ignorados.
3. *Alertas* mostra o que verificar.

| Alerta | Significado |
|---|---|
| Quilómetros, Taxímetro | O turno não começa onde acabou o anterior do mesmo táxi |
| Em falta | Salto na numeração dos relatórios do motorista |
| Número repetido | Dois relatórios diferentes com o mesmo número |
| Sobreposição | Dois turnos do mesmo táxi ao mesmo tempo |
| Total diferente | O valor indicado pelo motorista não é o recalculado |

Para corrigir um relatório, o motorista usa *Enviados > Corrigir*. O gestor pode anular um turno, com motivo. Nada é apagado.

## Instalação e atualizações

As duas páginas instalam-se como aplicações (PWA), com o botão *Instalar aplicação* no rodapé (Chrome, Edge, Android). No iPhone: *Partilhar > Adicionar ao ecrã principal*.

Cada push para `main` publica uma versão nova. Não é preciso reinstalar nem mudar números à mão:

1. A aplicação procura versões novas ao abrir, ao voltar a ela e de hora a hora. Também há *Procurar atualizações* no rodapé.
2. Descarrega a versão nova completa em segundo plano e verifica cada ficheiro. Se a publicação estiver a meio ou a rede falhar, mantém a atual e tenta mais tarde.
3. Mostra *Há uma versão nova* com o botão *Atualizar*. Quem não carregar recebe-a depois de fechar a aplicação por completo e voltar a abri-la.

Configuração, rascunho, histórico e pasta de dados mantêm-se. Já a percentagem, os táxis e os contactos de um motorista não vêm nas atualizações: mudam com um link novo.

A versão em uso aparece no rodapé, por exemplo `0.2.0-1a2b3c4`: o número do `package.json` e um resumo do conteúdo.

## Dados

```
frota.toml                   táxis, motoristas e contactos
registos/2026-03/10.toml     turnos do táxi 10 iniciados em março de 2026
relatorios/turnos.xlsx       gerado pelo botão "Gravar Excel"
```

Os registos guardam só o que o motorista indicou e a percentagem em vigor quando foram importados. Os totais são sempre recalculados. Os ficheiros podem ser editados à mão, mas os comentários perdem-se quando a aplicação os volta a gravar. Um ficheiro com erros é assinalado e nunca é reescrito.

O Excel tem uma linha por turno válido e resumos por táxi e por motorista, de todos os meses. Outro livro pode ligar-se a ele por Power Query. Alterações feitas no Excel não voltam à aplicação e perdem-se quando for gerado de novo.

## Alterar o formulário

O formulário é definido em `formularios/turno.v1.toml`: campos, cálculos, regras e linhas da mensagem. Para o mudar:

1. copiar para `turno.v2.toml`, pôr `versao = 2` e fazer as alterações;
2. indicar `atual = "turno.v2"` em `formularios/indice.toml`;
3. publicar. Os telemóveis passam a usar o formulário novo quando se atualizam, e o gestor deve atualizar também, para o conseguir ler.

Não alterar uma versão já usada: as mensagens antigas são lidas com ela. Os relatórios usam as chaves da versão 1 (`valor`, `km`, `gasoleo`…), por isso convém mantê-las.

## Limitações

- A aplicação não sabe se o motorista carregou mesmo em "enviar". A numeração permite detetar as falhas.
- A referência no fim da mensagem deteta texto cortado ou alterado, mas não é uma assinatura. A garantia de autoria é a conta de onde a mensagem chegou.
- A pasta deve ser usada por uma pessoa de cada vez.
- O consumo (L/100 km) só é fiável em períodos com vários abastecimentos.
- No iPhone, a aplicação instalada no ecrã principal pode abrir por configurar. Nesse caso, cola-se lá o mesmo link.
- No Safari e no Firefox, o gestor só consulta; para gravar é preciso Chrome ou Edge.
- É uma ferramenta de gestão e não substitui a faturação certificada. Os registos têm dados pessoais dos motoristas.

## Desenvolvimento

`npm start` serve o código diretamente, sem cópia offline. `npm run start:pwa` constrói e serve a versão a publicar em <http://localhost:8001/>, para experimentar instalação e atualizações. `npm test` corre os testes. `vendor/smol-toml.js` é a biblioteca [smol-toml](https://github.com/squirrelchat/smol-toml) 1.9.1 (BSD-3-Clause). O aspeto, o armazenamento e o servidor local são adaptados do WABS.
