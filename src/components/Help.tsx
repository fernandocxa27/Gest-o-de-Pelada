/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import Markdown from 'react-markdown';
import { HelpCircle, BookOpen, MessageCircle, Youtube, Instagram, Info, Share2, Copy, Check, X as CloseIcon } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { toast } from 'sonner';
import { motion, AnimatePresence } from 'motion/react';

import { SYSTEM_NAME } from '../constants/system';

const HELP_CONTENT = `
# Guia do ${SYSTEM_NAME} ⚽

Bem-vindo ao sistema de gestão da sua pelada! Aqui você encontra tudo o que precisa para organizar seu grupo de forma profissional.

## 👥 Jogadores
No módulo de jogadores, você pode cadastrar todos os participantes.
- **Mensalista:** Paga um valor fixo por mês.
- **Avulso:** Paga apenas quando comparece.
- **Goleiro:** Geralmente isento de pagamento.
- **Vem/Falta:** Use o botão de check para marcar quem confirmou presença na próxima pelada.

## ⚽ Campo (Escalação)
Aqui você visualiza o time em campo.
- **Drag & Drop:** Arraste os jogadores do banco para o campo ou entre os times.
- **Embaralhar:** O sistema distribui automaticamente os jogadores presentes entre os times A, B (e C se configurado).
- **Sessão:** Selecione a data da pelada para salvar a escalação daquele dia.

## 💰 Financeiro
Controle total do caixa do grupo.
- **Mensalidades:** Gere as cobranças do mês com um clique. O sistema verifica quem é mensalista e cria a dívida.
- **Pagamentos:** Registre quando um jogador pagar. O saldo dele será atualizado automaticamente.
- **Despesas:** Registre gastos com bola, quadra ou lanche.
- **Rateio:** Você pode dividir uma despesa entre todos os presentes daquela data.

## 📊 Ranking / Artilharia
Acompanhe o desempenho do grupo.
- **Lançamentos:** Após a pelada, lance os gols, assistências e dê uma nota para cada jogador.
- **Ranking Mensal/Anual:** O sistema calcula automaticamente a artilharia, garçom e o melhor jogador do período.

## 🏆 Placar / Story
Gere uma imagem profissional para postar no Instagram do grupo.
- Escolha a data da pelada.
- O sistema monta o placar e a lista de artilheiros.
- Clique em "Baixar PNG" e poste no seu Story!

---
### Dicas e Problemas Comuns
- **O saldo do jogador está errado?** Verifique no Ledger se há cobranças ou pagamentos duplicados.
- **Como trocar a logo?** Vá em configurações (em breve) ou peça ao administrador para atualizar a URL da imagem.
- **Backup:** Exporte sempre um arquivo JSON para garantir que seus dados estejam seguros fora do navegador.
`;

export default function Help() {
  const { userRole, groupId, members, config } = useApp();
  const [copied, setCopied] = React.useState(false);
  const [showSupport, setShowSupport] = React.useState(false);

  const [showInviteModal, setShowInviteModal] = React.useState(false);

  const admin = members.find(m => m.role === 'admin');

  const showSupportInfo = () => {
    if (!admin) {
      toast.error('Administrador não encontrado.');
      return;
    }
    setShowSupport(true);
  };

  const shareInviteLink = () => {
    if (!admin) {
      toast.error('Administrador não encontrado.');
      return;
    }
    setShowInviteModal(true);
  };

  const copyLink = () => {
    const url = `${window.location.origin}?join=${groupId || ''}`;
    const message = `⚽ Convite para participar do grupo ${config?.name || SYSTEM_NAME} no App ${SYSTEM_NAME}!\n\nClique no link abaixo para entrar e acompanhar as peladas, financeiro e ranking:\n${url}`;
    navigator.clipboard.writeText(message);
    setCopied(true);
    toast.success('Link de convite copiado com sucesso!', {
      description: 'Agora você pode colar no WhatsApp do seu grupo.',
      action: {
        label: 'Fechar',
        onClick: () => {}
      }
    });
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <AnimatePresence>
        {showSupport && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="card max-w-sm w-full p-6 relative shadow-2xl border-brand-primary/20"
            >
              <button 
                onClick={() => setShowSupport(false)}
                className="absolute top-4 right-4 p-1 text-text-muted hover:text-text-main transition-colors"
              >
                <CloseIcon size={20} />
              </button>

              <div className="flex items-center gap-4 mb-6">
                <div className="w-12 h-12 rounded-2xl bg-brand-primary/10 text-brand-primary flex items-center justify-center">
                  <MessageCircle size={24} />
                </div>
                <div>
                  <h3 className="font-bold text-lg text-text-main">Suporte</h3>
                  <p className="text-xs text-text-muted">Informações de contato</p>
                </div>
              </div>

              <div className="space-y-4">
                <div className="bg-bg-tertiary p-4 rounded-xl border border-border-main/50">
                  <p className="text-[10px] text-text-muted uppercase font-black tracking-widest mb-1">E-mail do Admin</p>
                  <p className="text-sm font-bold text-text-main break-all">{admin?.email}</p>
                </div>
                <div className="bg-bg-tertiary p-4 rounded-xl border border-border-main/50">
                  <p className="text-[10px] text-text-muted uppercase font-black tracking-widest mb-1">ID do Grupo</p>
                  <p className="text-sm font-bold text-brand-accent font-mono">{groupId}</p>
                </div>
              </div>

              <button 
                onClick={() => setShowSupport(false)}
                className="w-full btn btn-primary mt-6 py-3"
              >
                Entendi
              </button>
            </motion.div>
          </div>
        )}

        {showInviteModal && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="card max-w-sm w-full p-6 relative shadow-2xl border-brand-primary/20"
            >
              <button 
                onClick={() => setShowInviteModal(false)}
                className="absolute top-4 right-4 p-1 text-text-muted hover:text-text-main transition-colors"
              >
                <CloseIcon size={20} />
              </button>

              <div className="flex items-center gap-4 mb-6">
                <div className="w-12 h-12 rounded-2xl bg-brand-primary/10 text-brand-primary flex items-center justify-center">
                  <Share2 size={24} />
                </div>
                <div>
                  <h3 className="font-bold text-lg text-text-main">Link de Convite</h3>
                  <p className="text-xs text-text-muted">Compartilhe com seu grupo</p>
                </div>
              </div>

              <div className="space-y-4">
                <div className="bg-bg-tertiary p-4 rounded-xl border border-border-main/50">
                  <p className="text-[10px] text-text-muted uppercase font-black tracking-widest mb-1">Mensagem Amigável</p>
                  <div className="text-[11px] font-medium text-text-secondary bg-white/50 p-3 rounded-lg border border-border-main/30 italic">
                    "⚽ Convite para participar do grupo {config?.name || SYSTEM_NAME} no App {SYSTEM_NAME}!..."
                  </div>
                </div>

                <div className="bg-bg-tertiary p-4 rounded-xl border border-border-main/50">
                  <p className="text-[10px] text-text-muted uppercase font-black tracking-widest mb-1">Responsável pelo Grupo</p>
                  <p className="text-sm font-bold text-text-main">{admin?.email}</p>
                </div>

                <div className="bg-bg-tertiary p-4 rounded-xl border border-border-main/50">
                  <p className="text-[10px] text-text-muted uppercase font-black tracking-widest mb-1">ID do Grupo</p>
                  <p className="text-sm font-bold text-brand-accent font-mono">{groupId}</p>
                </div>
              </div>

              <button 
                onClick={copyLink}
                className="w-full btn btn-primary mt-6 py-3 flex items-center justify-center gap-2"
              >
                {copied ? <Check size={18} /> : <Copy size={18} />}
                {copied ? 'Copiado!' : 'Copiar Link Amigável'}
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <div className="card bg-blue-primary text-white p-8 overflow-hidden relative">
        <div className="relative z-10">
          <h2 className="text-3xl font-bold mb-2">Central de Ajuda</h2>
          <p className="opacity-80">Tudo o que você precisa saber para dominar o app.</p>
        </div>
        <HelpCircle size={120} className="absolute -bottom-4 -right-4 opacity-10" />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {userRole === 'admin' && (
          <div className="card flex items-center gap-3 border-brand-primary/20 bg-brand-primary/5">
            <div className="w-10 h-10 rounded-full bg-brand-primary text-white flex items-center justify-center">
              <Share2 size={20} />
            </div>
            <div className="flex-1">
              <div className="font-bold text-sm">Convidar Membros</div>
              <button 
                onClick={shareInviteLink}
                className="text-[10px] text-brand-primary font-bold uppercase tracking-wider flex items-center gap-1 mt-1 hover:underline"
              >
                {copied ? <Check size={10} /> : <Copy size={10} />}
                {copied ? 'Copiado!' : 'Copiar Convite Amigável'}
              </button>
            </div>
          </div>
        )}
        <a href="https://youtube.com" target="_blank" className="card flex items-center gap-3 hover:border-red-500 transition-colors group">
          <div className="w-10 h-10 rounded-full bg-red-100 text-red-600 flex items-center justify-center group-hover:bg-red-600 group-hover:text-white transition-colors">
            <Youtube size={20} />
          </div>
          <div>
            <div className="font-bold text-sm">Tutorial Vídeo</div>
            <div className="text-xs text-gray-400">Assista no YouTube</div>
          </div>
        </a>
        <a href="https://instagram.com/futerca2024" target="_blank" className="card flex items-center gap-3 hover:border-pink-500 transition-colors group">
          <div className="w-10 h-10 rounded-full bg-pink-100 text-pink-600 flex items-center justify-center group-hover:bg-pink-600 group-hover:text-white transition-colors">
            <Instagram size={20} />
          </div>
          <div>
            <div className="font-bold text-sm">Instagram</div>
            <div className="text-xs text-gray-400">Siga @futerca2024</div>
          </div>
        </a>
        <div 
          className="card flex items-center gap-3 hover:border-blue-500 transition-colors cursor-pointer group"
          onClick={showSupportInfo}
        >
          <div className="w-10 h-10 rounded-full bg-blue-100 text-blue-600 flex items-center justify-center group-hover:bg-blue-600 group-hover:text-white transition-colors">
            <MessageCircle size={20} />
          </div>
          <div>
            <div className="font-bold text-sm">Suporte</div>
            <div className="text-xs text-gray-400">Fale com o admin</div>
          </div>
        </div>
      </div>

      <div className="card p-8">
        <div className="prose prose-blue max-w-none">
          <Markdown>{HELP_CONTENT}</Markdown>
        </div>
      </div>

      <div className="card bg-gray-50 border-none flex items-start gap-4 p-6">
        <Info className="text-blue-primary shrink-0" size={24} />
        <div>
          <h4 className="font-bold text-sm mb-1">Sobre o {SYSTEM_NAME}</h4>
          <p className="text-xs text-gray-500 leading-relaxed">
            Este aplicativo foi desenvolvido para facilitar a vida de organizadores de peladas amadoras. 
            Utiliza tecnologia de ponta com Firebase para garantir que seus dados estejam sempre sincronizados e seguros.
            Versão 1.0.0 © 2026
          </p>
        </div>
      </div>
    </div>
  );
}
