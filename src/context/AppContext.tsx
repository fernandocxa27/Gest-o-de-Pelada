/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { createContext, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { onSnapshot, collection, doc, setDoc, updateDoc, deleteDoc, query, orderBy, limit, addDoc, serverTimestamp, DocumentSnapshot, getDoc, writeBatch, where } from 'firebase/firestore';
import { auth, db, handleFirestoreError } from '../firebase';
import { Jogador, Config, Sessao, LedgerEntry, AuditLog, UserRole, GroupMember, MemberStatus } from '../types';

interface AppContextType {
  user: User | null;
  userRole: UserRole | null;
  userStatus: MemberStatus | null;
  loading: boolean;
  isAuthReady: boolean;
  groupId: string | null;
  jogadores: Jogador[];
  members: GroupMember[];
  config: Config | null;
  sessoes: { [date: string]: Sessao };
  ledger: LedgerEntry[];
  auditLog: AuditLog[];
  activeTab: string;
  canCreateGroup: boolean;
  systemLogo: string;
  setActiveTab: (tab: string) => void;
  addAuditLog: (type: string, details: string) => Promise<void>;
  createGroup: (name: string) => Promise<void>;
  joinGroup: (id: string) => Promise<void>;
  updateMemberRole: (uid: string, role: UserRole) => Promise<void>;
  approveMember: (uid: string) => Promise<void>;
  rejectMember: (uid: string) => Promise<void>;
  removeMember: (uid: string) => Promise<void>;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

import { toast } from 'sonner';

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [userRole, setUserRole] = useState<UserRole | null>(null);
  const [userStatus, setUserStatus] = useState<MemberStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [groupId, setGroupId] = useState<string | null>(null);
  const [jogadores, setJogadores] = useState<Jogador[]>([]);
  const [members, setMembers] = useState<GroupMember[]>([]);
  const [config, setConfig] = useState<Config | null>(null);
  const [sessoes, setSessoes] = useState<{ [date: string]: Sessao }>({});
  const [ledger, setLedger] = useState<LedgerEntry[]>([]);
  const [auditLog, setAuditLog] = useState<AuditLog[]>([]);
  const [activeTab, setActiveTab] = useState('jogadores');
  const [canCreateGroup, setCanCreateGroup] = useState(false);
  const [systemLogo, setSystemLogo] = useState("https://cdn.tess.im/assets/uploads/76977467-334d-4054-9118-771128387878.png");

  useEffect(() => {
    const unsub = onSnapshot(doc(db, 'system', 'config'), (snapshot) => {
      if (snapshot.exists()) {
        const data = snapshot.data();
        if (data.logoUrl) {
          setSystemLogo(data.logoUrl);
        }
      }
    }, (e) => {
      console.error("Error fetching system config:", e);
    });
    return unsub;
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setIsAuthReady(true);
      if (!u) {
        setLoading(false);
        setGroupId(null);
      }
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!user) {
      setCanCreateGroup(false);
      return;
    }
    
    if (user.email === 'fernandocxa27@gmail.com') {
      setCanCreateGroup(true);
      return;
    }

    const unsub = onSnapshot(doc(db, 'authorized_creators', user.email!.toLowerCase()), (snapshot) => {
      setCanCreateGroup(snapshot.exists());
    }, (e) => {
      setCanCreateGroup(false);
    });
    return unsub;
  }, [user]);

  useEffect(() => {
    if (!user) return;

    // Listen to User document to get groupId
    const userRef = doc(db, 'users', user.uid);
    const unsubUser = onSnapshot(userRef, (snapshot) => {
      if (snapshot.exists()) {
        const data = snapshot.data();
        setGroupId(data.groupId || null);
        setUserRole(data.role || 'user');
        setUserStatus(data.status || 'approved');
        
        // If user has no group, we can stop loading now
        if (!data.groupId) {
          setLoading(false);
        }
      } else {
        setGroupId(null);
        setUserRole(null);
        setUserStatus(null);
        setLoading(false);
      }
    }, (e) => {
      setLoading(false);
      handleFirestoreError(e, 'get', 'users');
    });

    return unsubUser;
  }, [user]);

  useEffect(() => {
    if (!user || !groupId || userStatus !== 'approved') {
      if (user && groupId && (userStatus === 'pending' || userStatus === 'rejected')) {
        setLoading(false); // Stop loading for pending or rejected users
      }
      return;
    }

    // Listen to Config
    const configRef = doc(db, 'grupos', groupId, 'config', 'main');
    const unsubConfig = onSnapshot(configRef, (snapshot: DocumentSnapshot) => {
      if (snapshot.exists()) {
        setConfig(snapshot.data() as Config);
      }
    }, (e) => handleFirestoreError(e, 'get', 'config'));

    // Listen to Jogadores
    const unsubJogadores = onSnapshot(collection(db, 'grupos', groupId, 'jogadores'), (snapshot) => {
      const list = snapshot.docs.map(d => ({ id: d.id, ...d.data() } as Jogador));
      setJogadores(list);
    }, (e) => handleFirestoreError(e, 'list', 'jogadores'));

    // Listen to Sessoes
    const unsubSessoes = onSnapshot(collection(db, 'grupos', groupId, 'sessoes'), (snapshot) => {
      const map: { [date: string]: Sessao } = {};
      snapshot.docs.forEach(d => {
        map[d.id] = d.data() as Sessao;
      });
      setSessoes(map);
    }, (e) => handleFirestoreError(e, 'list', 'sessoes'));

    // Listen to Ledger
    const unsubLedger = onSnapshot(query(collection(db, 'grupos', groupId, 'ledger'), orderBy('date', 'desc')), (snapshot) => {
      const list = snapshot.docs.map(d => ({ id: d.id, ...d.data() } as LedgerEntry));
      setLedger(list);
    }, (e) => handleFirestoreError(e, 'list', 'ledger'));

    // Listen to AuditLog
    const unsubAudit = onSnapshot(query(collection(db, 'grupos', groupId, 'auditLog'), orderBy('at', 'desc'), limit(100)), (snapshot) => {
      const list = snapshot.docs.map(d => ({ id: d.id, ...d.data() } as AuditLog));
      setAuditLog(list);
      setLoading(false);
    }, (e) => {
      setLoading(false);
      handleFirestoreError(e, 'list', 'auditLog');
    });

    // Listen to Members (Users with same groupId)
    const unsubMembers = onSnapshot(query(collection(db, 'users'), where('groupId', '==', groupId), limit(100)), (snapshot) => {
      const list = snapshot.docs.map(d => ({ uid: d.id, ...d.data() } as GroupMember));
      setMembers(list);
    }, (e) => handleFirestoreError(e, 'list', 'users'));

    return () => {
      unsubConfig();
      unsubJogadores();
      unsubSessoes();
      unsubLedger();
      unsubAudit();
      unsubMembers();
    };
  }, [user, groupId, userStatus]);

  const addAuditLog = async (type: string, details: string) => {
    if (!user || !groupId) return;
    try {
      await addDoc(collection(db, 'grupos', groupId, 'auditLog'), {
        type,
        details,
        at: new Date().toISOString(),
        userId: user.uid
      });
    } catch (e) {
      handleFirestoreError(e, 'create', 'auditLog');
    }
  };

  const createGroup = async (name: string) => {
    if (!user) return;
    setLoading(true);
    try {
      const batch = writeBatch(db);
      const newGroupRef = doc(collection(db, 'grupos'));
      const newGroupId = newGroupRef.id;

      const initialConfig: Config = {
        feeMonthly: 50,
        feeSingle: 15,
        autoAvulso: true,
        name: name || "Meu Grupo de Futebol",
        logoUrl: "https://cdn.tess.im/assets/uploads/0084ef06-7841-4192-bf7f-084cb90b3c7e.png"
      };
      
      // 1. Create group document
      batch.set(doc(db, 'grupos', newGroupId), {
        name: name || "Meu Grupo de Futebol",
        createdAt: new Date().toISOString(),
        createdBy: user.uid
      });

      // 2. Create group config
      batch.set(doc(db, 'grupos', newGroupId, 'config', 'main'), initialConfig);

      // 3. Update user with new groupId
      batch.set(doc(db, 'users', user.uid), {
        groupId: newGroupId,
        email: user.email,
        name: user.displayName,
        role: 'admin',
        status: 'approved'
      }, { merge: true });

      await batch.commit();
      setGroupId(newGroupId);
      setUserRole('admin');
      setUserStatus('approved');
    } catch (e) {
      handleFirestoreError(e, 'write', 'grupos');
    } finally {
      setLoading(false);
    }
  };

  const joinGroup = async (id: string) => {
    if (!user) return;
    setLoading(true);
    try {
      // Check if group exists
      const configRef = doc(db, 'grupos', id, 'config', 'main');
      const configSnap = await getDoc(configRef);
      
      if (!configSnap.exists()) {
        throw new Error('Grupo não encontrado. Verifique o código e tente novamente.');
      }

      await setDoc(doc(db, 'users', user.uid), {
        groupId: id,
        email: user.email,
        name: user.displayName,
        photoURL: user.photoURL,
        role: 'user', // Default role when joining
        status: 'pending' // New members start as pending
      }, { merge: true });

      setGroupId(id);
      setUserStatus('pending');
    } catch (e) {
      setLoading(false);
      if (e instanceof Error && e.message.includes('Grupo não encontrado')) {
        throw e;
      }
      handleFirestoreError(e, 'write', 'users');
    } finally {
      setLoading(false);
    }
  };

  const updateMemberRole = async (uid: string, role: UserRole) => {
    if (!user || !groupId) return;
    try {
      await updateDoc(doc(db, 'users', uid), { role });
      await addAuditLog('ROLE_CHANGE', `Papel do usuário ${uid} alterado para ${role}`);
    } catch (e) {
      handleFirestoreError(e, 'update', 'users');
    }
  };

  const approveMember = async (uid: string) => {
    if (!user || !groupId) return;
    try {
      await updateDoc(doc(db, 'users', uid), { status: 'approved' });
      await addAuditLog('MEMBER_APPROVED', `Usuário ${uid} aprovado no grupo`);
      toast.success('Membro aprovado com sucesso!');
    } catch (e) {
      handleFirestoreError(e, 'update', 'users');
    }
  };

  const rejectMember = async (uid: string) => {
    if (!user || !groupId) return;
    try {
      await updateDoc(doc(db, 'users', uid), { groupId: null, role: 'user', status: 'rejected' });
      await addAuditLog('MEMBER_REJECTED', `Usuário ${uid} rejeitado do grupo`);
      toast.success('Solicitação rejeitada.');
    } catch (e) {
      handleFirestoreError(e, 'update', 'users');
    }
  };

  const removeMember = async (uid: string) => {
    if (!user || !groupId) return;
    try {
      await updateDoc(doc(db, 'users', uid), { groupId: null, role: 'user' });
      await addAuditLog('MEMBER_REMOVED', `Usuário ${uid} removido do grupo`);
      toast.success('Membro removido do grupo.');
    } catch (e) {
      handleFirestoreError(e, 'update', 'users');
    }
  };

  return (
    <AppContext.Provider value={{
      user, userRole, userStatus, loading, isAuthReady, groupId, jogadores, members, config, sessoes, ledger, auditLog, activeTab, canCreateGroup, systemLogo, setActiveTab, addAuditLog, createGroup, joinGroup, updateMemberRole, approveMember, rejectMember, removeMember
    }}>
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) throw new Error('useApp must be used within AppProvider');
  return context;
};
