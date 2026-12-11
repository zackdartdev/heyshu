# Privacy Policy · Política de Privacidade

Last updated · Última atualização: 2026-12-09 · Applies to Shu Island v1.2

[English](#english) · [Português (Brasil)](#português-brasil)

---

## English

### 1. Who is responsible
Shu Island is free software published by the individual developer **zackdartdev**
("we"). Contact: **support.shuisland@gmail.com**.

### 2. The short version
Shu runs on your computer. **What you say, write and store in Shu stays on your device**, and there
are no analytics. The only data we keep is your sign-in: name and e-mail (section 4).

### 3. What Shu processes on your device
| Data | Why | Where it stays |
| --- | --- | --- |
| Microphone audio | Wake word, voice commands, dictation, meeting notes | Processed in memory. Temporary audio buffers are deleted after transcription. Meeting audio is not saved: only the written notes are. |
| Transcripts, chats, reports, memories, tasks, notes, list of computer use actions | Features you use | Local app data folder |
| Clipboard history and ShuDrop items | Clipboard history and phone ↔ PC transfer | Local app data folder and `Downloads/ShuDrop` |
| Screen content (screenshots, OCR, accessibility tree) | Only when you use screen reading or computer use | Processed in memory; screenshots are saved only when you ask |
| Hardware info (RAM, GPU, battery, CPU) | Recommend a model, PC health dashboard | Local |
| Settings and paired phones | App preferences | Local; integration tokens are encrypted with the operating system (Windows DPAPI / macOS Keychain) |

### 4. When Shu uses the internet
The core features work offline. Shu connects to the internet only to:
- **Sign in**, once. Accounts run on Firebase Authentication (Google), which stores your e-mail, your
  name if you sign in with Google, a protected form of your password if you use one, and sign-in dates
  and IP addresses, possibly outside Brazil. We use it only to identify your account and keep it until
  you delete it (ShuStudio → Privacy → Delete account).
- **Download models** (from Hugging Face) after you confirm, on first launch or in ShuStudio.
- **Optional integrations you turn on** (for example Google Calendar, Google Tasks, Google Drive,
  Notion, MCP servers). Data flows directly between your device and that service, under that
  service's own privacy policy. We never receive it.
- **Cloud AI, if you add your own key and turn it on** (Anthropic, OpenAI, Google Gemini, OpenRouter,
  xAI, DeepSeek or Groq): your questions, attached files, the conversation, your memories and open
  tasks, and the results of the tools Shu uses to answer (such as a calendar event or a passage of one
  of your files) go to that provider. A second switch, "Superpoderes", also sends it screen text,
  meetings, selected text, computer use and reports. Your key is stored encrypted and goes only to its
  provider, whose terms and prices apply. With the cloud off, everything is answered on your computer.
- **Check releases** on GitHub, only if you open the download page or enable update checks.

ShuDrop works over your local network only and requires pairing each phone with a QR code.

### 5. Google user data
If you connect Google, Shu requests only the scopes needed for the features you enable (for
example read and create calendar events, read and create tasks, list Drive files). Google data is
used only to show it to you and act on your request inside Shu, cached locally, never transferred
to us or third parties, never used for advertising, and never used to train models. You can
disconnect at any time in ShuStudio → Integrations, which revokes the token and deletes the cache.
Shu's use of information received from Google APIs adheres to the Google API Services User Data
Policy, including the Limited Use requirements.

### 6. Legal bases (LGPD, Brazil)
We are the controller of your sign-in data, processed to provide the account you ask for (art. 7, V).
Everything else is processed on your own device, under your control. Where Brazilian law (Lei 13.709/2018) applies, processing relies on your
**consent** (art. 7, I): the microphone and the model download are asked on first launch; the wake
word, computer use and each integration start off and only work after you turn them on. You can
withdraw it at any time.

### 7. Your rights and controls
You can, at any time and without contacting us: export all your data (ShuStudio → Privacy →
Export; keys and clipboard history are left out for safety), delete all data (ShuStudio → Privacy →
Delete everything; files you received in `Downloads/ShuDrop` and screenshots in `Pictures/ShuCaptures`
are yours and stay), disconnect integrations,
unpair phones, turn off the microphone and wake word, or uninstall the app. LGPD rights (art. 18)
can also be raised through the contact above.

### 8. Children
Shu is not directed to children under 13. Parents may supervise its use.

### 9. Changes
We will publish changes to this policy in the repository and in release notes.

---

## Português (Brasil)

### 1. Quem é o responsável
A Shu Island é um software gratuito publicado pelo desenvolvedor individual
**zackdartdev** ("nós"). Contato: **support.shuisland@gmail.com**.

### 2. Resumo
A Shu roda no seu computador. **O que você diz, escreve e guarda na Shu fica no seu dispositivo**, e
não há métricas de uso. O único dado que guardamos é o do seu login: nome e e-mail (seção 4).

### 3. O que a Shu trata no seu dispositivo
| Dado | Para quê | Onde fica |
| --- | --- | --- |
| Áudio do microfone | Palavra de ativação, comandos de voz, ditado, notas de reunião | Processado em memória. Trechos temporários são apagados após a transcrição. O áudio das reuniões não é salvo: ficam só as notas escritas. |
| Transcrições, conversas, relatórios, memórias, tarefas, notas, lista do que a Shu fez no computador | Recursos que você usa | Pasta local de dados do app |
| Histórico da área de transferência e itens do ShuDrop | Histórico e transferência celular ↔ PC | Pasta local de dados e `Downloads/ShuDrop` |
| Conteúdo da tela (prints, OCR, árvore de acessibilidade) | Só quando você usa leitura de tela ou uso do computador | Processado em memória; prints só são salvos quando você pede |
| Informações do hardware (RAM, GPU, bateria, CPU) | Recomendar um modelo e mostrar a saúde do PC | Local |
| Configurações e celulares pareados | Preferências do app | Local; tokens de integrações são criptografados pelo sistema (DPAPI no Windows / Keychain no macOS) |

### 4. Quando a Shu usa a internet
Os recursos principais funcionam offline. A Shu só se conecta à internet para:
- **Entrar na conta**, uma vez. As contas usam o Firebase Authentication (Google), que guarda seu
  e-mail, seu nome se você entrar com o Google, uma forma protegida da senha se você usar uma, e datas
  e endereços IP de acesso, possivelmente fora do Brasil. Usamos isso só para identificar a sua conta,
  até você apagá-la (ShuStudio → Privacidade → Apagar conta).
- **Baixar modelos** (do Hugging Face), depois que você confirma, na primeira abertura ou no ShuStudio.
- **Integrações opcionais que você ativar** (por exemplo Google Agenda, Google Tarefas, Google Drive,
  Notion, servidores MCP). Os dados trafegam direto entre o seu dispositivo e o serviço, sob a
  política de privacidade dele. Nós nunca recebemos esses dados.
- **IA na nuvem, se você cadastrar a sua chave e ligar** (Anthropic, OpenAI, Google Gemini, OpenRouter,
  xAI, DeepSeek ou Groq): as suas perguntas, os arquivos anexados, a conversa, as suas memórias e
  tarefas abertas, e o resultado das ferramentas que a Shu usa para responder (como um evento da agenda
  ou um trecho de um arquivo seu) vão para esse provedor. Um segundo botão, "Superpoderes", também
  envia texto da tela, reuniões, texto selecionado, uso do computador e relatórios. A sua chave fica
  cifrada e só vai para o provedor dela, que tem os próprios termos e preços. Com a nuvem desligada,
  tudo é respondido no seu computador.
- **Verificar versões** no GitHub, apenas se você abrir a página de download ou ativar a busca por
  atualizações.

O ShuDrop funciona apenas na sua rede local e exige parear cada celular com um QR code.

### 5. Dados de usuário do Google
Se você conectar o Google, a Shu pede apenas as permissões necessárias para os recursos que você
ativar (por exemplo ler e criar eventos, ler e criar tarefas, listar arquivos do Drive). Esses
dados são usados só para mostrar a você e cumprir o seu pedido dentro da Shu, ficam em cache local,
nunca são transferidos para nós ou terceiros, nunca são usados para publicidade e nunca são usados
para treinar modelos. Você pode desconectar a qualquer momento em ShuStudio → Integrações, o que
revoga o acesso e apaga o cache. O uso de informações recebidas das APIs do Google segue a Google
API Services User Data Policy, incluindo os requisitos de Uso Limitado.

### 6. Bases legais (LGPD)
Somos os controladores dos dados do seu login, tratados para oferecer a conta que você pede (art. 7º,
V). Todo o resto é tratado no seu próprio dispositivo, sob o seu controle. Quando a Lei 13.709/2018 se aplicar, o tratamento se baseia no seu
**consentimento** (art. 7º, I): o microfone e o download do modelo são pedidos na primeira abertura; a
palavra de ativação, o uso do computador e cada integração começam desligados e só funcionam depois
que você liga. Você pode revogar a qualquer momento.

### 7. Seus direitos e controles
A qualquer momento, sem precisar falar conosco, você pode: exportar todos os seus dados
(ShuStudio → Privacidade → Exportar; chaves e área de transferência ficam de fora, por segurança), apagar tudo
(ShuStudio → Privacidade → Apagar tudo; os arquivos em `Downloads/ShuDrop` e os prints em
`Imagens/ShuCaptures` são seus e ficam),
desconectar integrações, despareiar celulares, desligar o microfone e a palavra de ativação ou
desinstalar o app. Os direitos do art. 18 da LGPD também podem ser exercidos pelo contato acima.

### 8. Crianças
A Shu não é direcionada a menores de 13 anos. Os responsáveis podem supervisionar o uso.

### 9. Alterações
Publicaremos mudanças nesta política no repositório e nas notas de cada versão.
