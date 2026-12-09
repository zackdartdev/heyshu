/** The 45 reactions from site/reacoes.html, by group, with when each one plays. */
export const REACTION_GROUPS: Record<string, [string, string][]> = {
  Pensando: [
    ['Pensando', 'Enquanto o Qwen gera a resposta.'],
    ['Processando', 'Executando várias ferramentas em sequência.'],
    ['Calculando', 'Contas, conversões e diagnósticos do PC.'],
    ['Lembrando', 'Buscando algo na memória.'],
    ['Procurando arquivo', 'Localizando arquivos no PC.'],
    ['Curiosa', 'Quando a pergunta é ambígua.'],
    ['Carregando o modelo', 'Primeira resposta, enquanto o Qwen3 entra na memória.'],
  ],
  Escutando: [
    ['Acordou', 'Ouviu "Ei Shu".'],
    ['Ouvindo', 'Microfone aberto.'],
    ['Entendi', 'Comando reconhecido, antes de executar.'],
    ['Ditando', 'Segurando o Ctrl direito.'],
  ],
  Concluído: [
    ['Feito', 'Uma ação concluída com sucesso.'],
    ['Conseguiu!', 'Algo grande deu certo.'],
    ['Tarefa criada', 'Nova tarefa salva.'],
    ['Timer acabou', 'O timer chegou a zero.'],
    ['Arquivo recebido', 'Um arquivo chegou do celular.'],
    ['Anotado', 'Guardou algo na memória.'],
  ],
  Emoções: [
    ['Feliz', 'Respostas leves, bom dia.'],
    ['Rindo', 'Uma piada.'],
    ['Apaixonada', '"Obrigado, Shu."'],
    ['Surpresa', 'Algo fora do padrão.'],
    ['Confusa', 'Não entendeu o comando.'],
    ['Triste', 'Algo pedido não é possível.'],
    ['Brava', 'O Windows Update de novo.'],
    ['Envergonhada', 'Um elogio.'],
    ['Orgulhosa', 'Uma rotina longa sem erro.'],
    ['Entediada', 'Muito tempo sem interação.'],
    ['Empolgada', 'Música favorita, fim de expediente.'],
  ],
  Energia: [
    ['Sonolenta', 'Fim da noite.'],
    ['Dormindo', 'Não perturbe ou PC ocioso.'],
    ['Acordando', 'Saindo do modo dormir.'],
    ['Bateria fraca', 'Bateria abaixo de 15%.'],
    ['Carregando', 'Carregador conectado.'],
  ],
  Sistema: [
    ['Erro', 'Uma ação falhou.'],
    ['Aviso', 'Algo pede atenção.'],
    ['Tocando música', 'Um player começou a tocar.'],
    ['Modo foco', 'Pomodoro rodando.'],
    ['Microfone desligado', 'O "Ei Shu" foi desativado.'],
  ],
  Interação: [
    ['Olá', 'Primeira abertura do dia.'],
    ['Escondendo', 'Tela cheia ou "se esconde".'],
    ['Cócegas', 'Clique duplo no notch.'],
    ['Arquivo chegando', 'Arrastando um arquivo até o notch.'],
    ['Olhar de lado', 'Um aviso discreto.'],
    ['Revirando os olhos', 'Adiou o mesmo lembrete de novo.'],
    ['Piscadela', '"Shu, você é a melhor."'],
  ],
};

export const REACTION_NAMES: string[] = Object.values(REACTION_GROUPS).flatMap((g) => g.map(([n]) => n));
