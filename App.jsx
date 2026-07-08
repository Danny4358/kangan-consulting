import React, { useState, useEffect, useMemo } from 'react';
import { Loader2, BellRing, CheckCircle, Clock, Users, QrCode, ArrowRight, FileSpreadsheet, BarChart3, Edit2, Save, X, MessageSquareText } from 'lucide-react';
import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth, signInAnonymously, onAuthStateChanged } from 'firebase/auth';
import { getFirestore, doc, setDoc, onSnapshot } from 'firebase/firestore';

// --- Firebase 설정 및 초기화 ---
const firebaseConfig = {
  apiKey: "AIzaSyBK9buFmw5EwaY_w7eeyyjGoUgGTE551DI",
  authDomain: "consulting-manager-cba8a.firebaseapp.com",
  projectId: "consulting-manager-cba8a",
  storageBucket: "consulting-manager-cba8a.firebasestorage.app",
  messagingSenderId: "21611411712",
  appId: "1:21611411712:web:511cee03efab115edd9be5"
};

const app = !getApps().length ? initializeApp(firebaseConfig) : getApp();
const auth = getAuth(app);
const db = getFirestore(app);
const appId = typeof __app_id !== 'undefined' ? __app_id : 'default-app-id';

// --- 기초 설정 데이터 ---
const TEACHERS = [
  { name: '이민호AT', room: '401' }, { name: '전종현T', room: '401' },
  { name: '김학림T', room: '402' }, { name: '신현철T', room: '402' },
  { name: '조영신T', room: '301' }, { name: '백종수T', room: '301' },
  { name: '김춘근T', room: '302' }, { name: '지종규T', room: '302' },
  { name: '이민호BT', room: '303' }, { name: '김희준T', room: '303' }
];

const TIME_SLOTS = [
  '09:30', '10:00', '10:30', '11:00', '11:30', 
  '12:00', '12:30', '13:00', '13:30', '14:00', 
  '14:30', '15:00', '15:30', '16:00', '16:30', '17:00', '17:30'
];

// --- 원장님 제공 명단 데이터 ---
const RAW_DATA = [
  "전종현T,09:30~10:00,윤성우(1532)", "전종현T,11:00~11:30,강태우(7482)", "전종현T,11:30~12:00,강민준(1892)",
  "전종현T,14:00~14:30,양진서(5080)", "전종현T,15:00~15:30,이진웅(4253)", "전종현T,15:30~16:00,김수은(3364)",
  "전종현T,16:00~16:30,이윤진(2108)", "전종현T,16:30~17:00,임여준(7908)", "전종현T,17:00~17:30,성욱현(4049)",
  "김학림T,11:00~11:30,박성연(4815)", "김학림T,11:30~12:00,송수빈(5337)", "김학림T,13:30~14:00,강서윤(2790)",
  "김학림T,14:00~14:30,김정윤(1749)", "김학림T,14:30~15:00,이동규(2371)", "신현철T,11:30~12:00,김나현(3679)",
  "백종수T,10:00~10:30,정구현(5177)", "백종수T,11:00~11:30,김서아(0345)", "백종수T,11:30~12:00,권소연(2604)",
  "백종수T,12:00~12:30,이서연(6288)", "백종수T,13:30~14:00,이현민(7480)", "백종수T,14:00~14:30,이민하(6837)",
  "김춘근T,09:30~10:00,김재현(5675)", "김춘근T,13:30~14:00,안예진(2911)", "김춘근T,14:00~14:30,한지혜(5599)",
  "김춘근T,15:00~15:30,이승아(1688)", "김춘근T,15:30~16:00,홍예림(3695)", "김춘근T,16:00~16:30,김서원(8421)",
  "지종규T,11:00~11:30,윤슬기(550)", "지종규T,11:30~12:00,신유정(7566)", "지종규T,16:00~16:30,홍석채(2964)",
  "지종규T,16:30~17:00,신희건(2420)", "지종규T,17:00~17:30,김세현(5789)", "이민호BT,14:00~14:30,이하준(5726)",
  "이민호BT,15:00~15:30,조은솔(6474)", "이민호BT,16:00~16:30,현세영(7821)", "이민호BT,16:30~17:00,이영석(8582)",
  "김희준T,14:00~14:30,이채민(4087)", "김희준T,14:30~15:00,최승빈(8945)", "김희준T,16:30~17:00,박시우(7232)"
];

// 초기 데이터 변환
const INITIAL_SCHEDULE = RAW_DATA.map((row) => {
  const [teacher, timeRange, nameWithPhone] = row.split(',');
  const time = timeRange.split('~')[0]; // "09:30" 추출
  const name = nameWithPhone.replace(/[0-9()]/g, '').trim();
  const phone = nameWithPhone.replace(/[^0-9]/g, '');
  return { id: `${teacher}_${time}`, teacher, time, name, phone, status: '예약됨', type: 'booked', memo: '' };
});

export default function App() {
  const [user, setUser] = useState(null);
  const [schedule, setSchedule] = useState([]);
  const [callRequests, setCallRequests] = useState([]);
  const [activeTab, setActiveTab] = useState('admin');
  
  const [editingCell, setEditingCell] = useState(null);
  const [toast, setToast] = useState(null);
  const [parentInput, setParentInput] = useState('');
  const [checkInResult, setCheckInResult] = useState(null);

  // 1. 보안 인증
  useEffect(() => {
    signInAnonymously(auth).catch(console.error);
    const unsubscribe = onAuthStateChanged(auth, setUser);
    return () => unsubscribe();
  }, []);

  // 2. 실시간 동기화
  useEffect(() => {
    if (!user) return;
    const stateRef = doc(db, 'artifacts', appId, 'public', 'data', 'consulting', 'main_state');
    
    const unsubscribe = onSnapshot(stateRef, (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        setSchedule(data.schedule && data.schedule.length > 0 ? data.schedule : INITIAL_SCHEDULE);
        setCallRequests(data.callRequests || []);
      } else {
        setDoc(stateRef, { schedule: INITIAL_SCHEDULE, callRequests: [] });
      }
    }, (err) => console.error("Firestore 동기화 오류:", err));

    return () => unsubscribe();
  }, [user]);

  // 실시간 통계 계산
  const stats = useMemo(() => {
    let total = 0, done = 0, inProgress = 0, other = 0;
    schedule.forEach(s => {
      if (s.type === 'booked') {
        total++;
        if (s.status === '종료') done++;
        else if (s.status === '대기중' || s.status === '진행중') inProgress++;
        else if (s.status === '기타') other++;
      }
    });
    return { total, done, inProgress, other };
  }, [schedule]);

  const showToast = (msg, isError = false) => {
    setToast({ msg, isError });
    setTimeout(() => setToast(null), 2500);
  };

  // 모달 오픈 (빈자리 클릭 포함)
  const openEditModal = (teacher, time) => {
    const existing = schedule.find(s => s.teacher === teacher && s.time === time);
    if (existing) {
      setEditingCell({ ...existing });
    } else {
      const isLunch = ['12:00', '12:30', '13:00'].includes(time);
      setEditingCell({
        id: `${teacher}_${time}`,
        teacher,
        time,
        type: isLunch ? 'lunch' : 'empty',
        status: 'none',
        name: '',
        phone: '',
        memo: ''
      });
    }
  };

  // 모달에서 수정 내용 저장
  const saveCell = async (e) => {
    e.preventDefault();
    let nextCallRequests = [...callRequests];
    // ✨ 진행중으로 변경 시 호출 알림 자동 해제
    if (editingCell.type === 'booked' && editingCell.status === '진행중') {
       nextCallRequests = nextCallRequests.filter(name => name !== editingCell.teacher);
    }

    const nextSchedule = [...schedule];
    const existingIndex = nextSchedule.findIndex(s => s.id === editingCell.id);
    
    if (existingIndex !== -1) {
      nextSchedule[existingIndex] = editingCell;
    } else {
      nextSchedule.push(editingCell);
    }

    await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'consulting', 'main_state'), {
      schedule: nextSchedule,
      callRequests: nextCallRequests
    }, { merge: true });

    setEditingCell(null);
    showToast('스케줄이 업데이트 되었습니다.');
  };

  // 선생님 안내 요청
  const requestTeacherHelp = async (teacherName) => {
    const nextCallRequests = [...new Set([...callRequests, teacherName])];
    await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'consulting', 'main_state'), {
      callRequests: nextCallRequests
    }, { merge: true });
    showToast(`${teacherName} 다음 분 안내를 요청했습니다.`);
  };

  // 안내 요청 취소
  const cancelTeacherHelp = async (teacherName) => {
    const nextCallRequests = callRequests.filter(name => name !== teacherName);
    await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'consulting', 'main_state'), {
      callRequests: nextCallRequests
    }, { merge: true });
  };

  // 학부모 도착 알림 (QR)
  const handleParentCheckIn = async (e) => {
    e.preventDefault();
    const searchName = parentInput.replace(/[0-9]/g, '').trim(); 
    const searchPhone = parentInput.replace(/[^0-9]/g, '');      

    let studentIndex = -1;
    for (let i = 0; i < schedule.length; i++) {
       if (schedule[i].type !== 'booked') continue;
       const sName = schedule[i].name;
       const sPhone = schedule[i].phone;
       
       if (sName === searchName && (!searchPhone || sPhone === searchPhone)) {
           studentIndex = i;
           break;
       }
    }

    if (studentIndex !== -1) {
       const student = schedule[studentIndex];
       if (student.status !== '예약됨') {
           setCheckInResult({ type: 'info', text: '이미 도착 확인이 완료된 예약입니다.' });
       } else {
           const nextSchedule = [...schedule];
           nextSchedule[studentIndex] = { ...student, status: '대기중' };
           
           await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'consulting', 'main_state'), {
              schedule: nextSchedule
           }, { merge: true });
           
           setCheckInResult({ type: 'success', text: `${searchName} 학부모님, 도착 확인되었습니다! 잠시 대기해주세요.` });
           setParentInput('');
           showToast(`${searchName} 학생 도착 알림이 접수되었습니다.`);
       }
    } else {
       setCheckInResult({ type: 'error', text: '예약 정보를 찾을 수 없습니다. 데스크에 문의해주세요.' });
    }
    setTimeout(() => setCheckInResult(null), 5000);
  };

  // 표 셀 렌더링 함수
  const renderTableCell = (teacherName, time) => {
    const data = schedule.find(s => s.teacher === teacherName && s.time === time);
    
    if (!data || data.type === 'empty') {
      const isLunch = ['12:00', '12:30', '13:00'].includes(time);
      if (isLunch) {
        return <td key={time} onClick={() => openEditModal(teacherName, time)} className="p-2 border border-gray-300 bg-[#8b1a2b] text-white text-center text-sm cursor-pointer hover:opacity-90 min-w-[100px] transition-all">점심시간</td>;
      }
      return <td key={time} onClick={() => openEditModal(teacherName, time)} className="p-2 border border-gray-300 bg-pink-50 text-pink-600 text-center text-sm cursor-pointer hover:bg-pink-100 min-w-[100px] transition-all">빈자리</td>;
    }

    if (data.type === 'lunch') {
       return <td key={time} onClick={() => openEditModal(teacherName, time)} className="p-2 border border-gray-300 bg-[#8b1a2b] text-white text-center text-sm cursor-pointer hover:opacity-90 min-w-[100px] transition-all">점심시간</td>;
    }

    const isArrived = data.status === '대기중';
    const isInProgress = data.status === '진행중';
    const isDone = data.status === '종료';
    const isOther = data.status === '기타';
    
    return (
      <td 
        key={time}
        onClick={() => openEditModal(teacherName, time)}
        className={`p-2 border border-gray-300 cursor-pointer transition-all min-w-[110px] relative group
          ${isArrived ? 'bg-emerald-100 shadow-inner' : 
            isInProgress ? 'bg-blue-100 shadow-inner' :
            isDone ? 'bg-gray-100 opacity-60' : 
            isOther ? 'bg-orange-50 border-dashed' : 'bg-white hover:bg-gray-50'}
        `}
      >
        <div className={`text-center relative z-10 ${isDone || isOther ? 'line-through text-gray-400' : ''}`}>
          <div className={`font-bold flex justify-center items-center gap-1 ${isArrived ? 'text-emerald-900' : isInProgress ? 'text-blue-900' : isOther ? 'text-orange-700' : 'text-gray-800'}`}>
            {data.name}
            {data.memo && <MessageSquareText className="w-3 h-3 text-indigo-400" />}
          </div>
          <div className={`text-[11px] font-mono mt-0.5 ${isArrived ? 'text-emerald-700' : isInProgress ? 'text-blue-700' : 'text-gray-400'}`}>
            {data.phone}
          </div>
          
          {/* 상태 뱃지 (옵션) */}
          {isArrived && <div className="text-[10px] bg-emerald-500 text-white px-1.5 rounded-full mt-1 inline-block animate-pulse">대기중</div>}
          {isInProgress && <div className="text-[10px] bg-blue-500 text-white px-1.5 rounded-full mt-1 inline-block">진행중</div>}
          {isOther && <div className="text-[10px] bg-orange-400 text-white px-1.5 rounded-full mt-1 inline-block">기타</div>}
        </div>
      </td>
    );
  };


  if (!user) {
    return (
      <div className="flex flex-col h-screen items-center justify-center bg-gray-50">
        <Loader2 className="w-10 h-10 animate-spin text-indigo-600 mb-4" />
        <p className="text-gray-500 font-medium">안전한 데이터베이스 연결 중...</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-screen bg-[#f8f9fa] font-sans">
      {/* --- 상단 네비게이션 헤더 --- */}
      <header className="bg-white border-b border-gray-200 px-6 py-3 flex justify-between items-center shadow-sm z-30 shrink-0">
        <div className="flex items-center gap-3">
          <div className="bg-indigo-600 p-2 rounded-lg text-white">
            <Users className="w-5 h-5" />
          </div>
          <h1 className="text-xl font-bold text-gray-800 tracking-tight">통합 컨설팅 매니저</h1>
        </div>
        
        <div className="flex bg-gray-100 p-1 rounded-xl shadow-inner gap-1">
          <button onClick={() => setActiveTab('admin')} className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-bold transition-all ${activeTab === 'admin' ? 'bg-white text-indigo-700 shadow-sm' : 'text-gray-500 hover:text-gray-700 hover:bg-gray-200/50'}`}>
            <FileSpreadsheet className="w-4 h-4" /> 행정팀(대시보드)
          </button>
          <button onClick={() => setActiveTab('teacher')} className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-bold transition-all ${activeTab === 'teacher' ? 'bg-white text-indigo-700 shadow-sm' : 'text-gray-500 hover:text-gray-700 hover:bg-gray-200/50'}`}>
            <BellRing className="w-4 h-4" /> 선생님(호출기)
          </button>
          <button onClick={() => setActiveTab('parent')} className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-bold transition-all ${activeTab === 'parent' ? 'bg-white text-indigo-700 shadow-sm' : 'text-gray-500 hover:text-gray-700 hover:bg-gray-200/50'}`}>
            <QrCode className="w-4 h-4" /> 학부모(QR)
          </button>
        </div>
      </header>

      {/* --- 1. 관리자(행정) 탭 (테이블 UI 복원) --- */}
      {activeTab === 'admin' && (
        <main className="flex-1 flex flex-col p-4 md:p-6 overflow-hidden animate-in fade-in duration-300">
          <div className="flex justify-between items-end mb-4 shrink-0">
            <div>
              <h2 className="text-2xl font-bold text-gray-800">스케줄 마스터 대시보드</h2>
              <p className="text-gray-500 mt-1">엑셀 업로드 및 실시간 스케줄 제어 시스템</p>
            </div>
            <div className="flex items-center gap-6 bg-white px-5 py-2.5 rounded-xl border border-gray-200 shadow-sm">
                 <div className="text-gray-500 text-sm font-bold">당일 전체 현황</div>
                 <div className="flex gap-4">
                    <div className="flex items-center gap-2 text-gray-700"><span className="bg-gray-100 px-2 py-0.5 rounded-md text-xs border">총 예약</span> <span className="font-bold">{stats.total}명</span></div>
                    <div className="flex items-center gap-2 text-blue-700"><span className="bg-blue-50 px-2 py-0.5 rounded-md text-xs border border-blue-200">진행/대기</span> <span className="font-bold">{stats.inProgress}명</span></div>
                    <div className="flex items-center gap-2 text-emerald-700"><span className="bg-emerald-50 px-2 py-0.5 rounded-md text-xs border border-emerald-200">종료</span> <span className="font-bold">{stats.done}명</span></div>
                    <div className="flex items-center gap-2 text-orange-600"><span className="bg-orange-50 px-2 py-0.5 rounded-md text-xs border border-orange-200">기타(취소)</span> <span className="font-bold">{stats.other}명</span></div>
                 </div>
            </div>
          </div>

          <div className="flex-1 bg-white rounded-2xl shadow-md border border-gray-200 overflow-hidden flex flex-col relative">
            <div className="flex-1 overflow-auto relative custom-scrollbar">
              <table className="w-full border-collapse text-sm">
                <thead className="sticky top-0 z-20 shadow-sm">
                  <tr>
                    <th className="bg-[#f8f9fa] border-b border-gray-300 p-3 sticky left-0 z-30 min-w-[120px] text-gray-700 font-semibold">담당 선생님</th>
                    <th className="bg-[#f8f9fa] border-b border-gray-300 p-3 sticky left-[120px] z-30 min-w-[80px] text-gray-700 font-semibold">강의실</th>
                    {TIME_SLOTS.map(time => (
                      <th key={time} className="bg-[#f8f9fa] border-b border-l border-gray-300 p-3 font-semibold text-gray-700 min-w-[100px]">{time}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {TEACHERS.map((teacher) => (
                    <tr key={teacher.name} className="hover:bg-gray-50/50">
                      <td className="bg-white border-b border-gray-200 p-3 sticky left-0 z-10 font-bold text-gray-800 text-center shadow-[1px_0_0_0_#e5e7eb]">
                        <div className="flex flex-col items-center gap-1.5">
                          {teacher.name}
                          {callRequests.includes(teacher.name) && (
                            <button onClick={() => cancelTeacherHelp(teacher.name)} className="text-[11px] bg-red-500 hover:bg-red-600 text-white px-2.5 py-1 rounded-full animate-bounce shadow-md cursor-pointer whitespace-nowrap flex items-center gap-1 transition-colors">
                              <BellRing className="w-3 h-3" /> 호출됨!
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="bg-white border-b border-gray-200 p-3 sticky left-[120px] z-10 text-center text-gray-500 shadow-[1px_0_0_0_#e5e7eb]">
                        {teacher.room}
                      </td>
                      {TIME_SLOTS.map(time => renderTableCell(teacher.name, time))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </main>
      )}

      {/* --- 2. 선생님 호출기 탭 --- */}
      {activeTab === 'teacher' && (
        <main className="flex-1 flex flex-col items-center justify-center p-4">
          <div className="w-full max-w-4xl">
            <h2 className="text-2xl font-bold mb-6 text-gray-800 text-center">선생님 원격 안내 요청기</h2>
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4 animate-in fade-in duration-300">
              {TEACHERS.map(t => (
                <button 
                  key={t.name} 
                  onClick={() => requestTeacherHelp(t.name)} 
                  className={`p-6 rounded-2xl font-bold text-lg shadow-sm transition-all active:scale-95 flex flex-col items-center justify-center gap-3 h-36 ${
                    callRequests.includes(t.name) 
                      ? 'bg-red-50 text-red-600 border-2 border-red-300' 
                      : 'bg-white text-gray-800 border border-gray-200 hover:border-gray-400 hover:shadow-md'
                  }`}
                >
                  <span className="text-xl">{t.name}</span>
                  <span className="text-sm text-gray-400">{t.room}호</span>
                  <span className={`text-xs font-medium px-3 py-1 rounded-full mt-2 ${callRequests.includes(t.name) ? 'bg-red-100' : 'bg-gray-100 text-gray-500'}`}>
                    {callRequests.includes(t.name) ? '안내 요청 중...' : '안내 요청하기'}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </main>
      )}

      {/* --- 3. 학부모 신청(QR) 탭 --- */}
      {activeTab === 'parent' && (
        <main className="flex-1 flex justify-center items-center p-4">
          <div className="bg-white p-8 rounded-3xl shadow-xl w-full max-w-md border border-gray-200 overflow-hidden relative animate-in fade-in duration-300">
            <div className="absolute -top-6 -right-6 opacity-5"><QrCode size={120} /></div>
            <h2 className="text-2xl font-bold mb-2 text-gray-800">스마트 도착 알림</h2>
            <p className="text-sm text-gray-500 mb-8">안내 받으신 학생 이름과 번호를 입력해 주세요.</p>
            
            {checkInResult ? (
              <div className={`p-6 rounded-2xl text-center font-bold text-lg border-2 ${
                checkInResult.type === 'success' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 
                checkInResult.type === 'info' ? 'bg-blue-50 text-blue-700 border-blue-200' : 'bg-red-50 text-red-700 border-red-200'
              }`}>
                {checkInResult.type === 'success' && <CheckCircle size={40} className="mx-auto mb-3 text-emerald-500" />}
                {checkInResult.text}
              </div>
            ) : (
              <form onSubmit={handleParentCheckIn} className="space-y-6">
                <div>
                  <label className="block text-sm font-bold text-gray-700 mb-2">학생 이름(번호 포함)</label>
                  <input
                    type="text"
                    placeholder="예: 윤성우1532"
                    value={parentInput}
                    onChange={(e) => setParentInput(e.target.value)}
                    className="w-full p-4 border-2 border-gray-200 rounded-xl focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100 outline-none text-lg transition-all"
                    required
                  />
                </div>
                <button type="submit" className="w-full bg-indigo-600 text-white font-bold py-4 rounded-xl text-lg hover:bg-indigo-700 transition-colors shadow-lg flex items-center justify-center gap-2">
                  도착 알림 보내기 <ArrowRight size={20} />
                </button>
              </form>
            )}
          </div>
        </main>
      )}

      {/* --- 상태 변경 상세 모달 --- */}
      {editingCell && (
        <div className="fixed inset-0 bg-gray-900/60 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden animate-in zoom-in duration-200">
            <div className="px-6 py-4 border-b border-gray-100 flex justify-between items-center bg-gray-50">
              <h3 className="font-bold text-gray-800 text-lg">스케줄 상태 제어</h3>
              <button onClick={() => setEditingCell(null)} className="text-gray-400 hover:text-gray-600 bg-white rounded-full p-1.5 border hover:bg-gray-100 transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>
            
            <form onSubmit={saveCell} className="p-6 space-y-5">
              <div className="bg-indigo-50 text-indigo-800 p-3.5 rounded-xl text-sm font-bold border border-indigo-100 flex justify-between items-center shadow-sm">
                <span className="flex items-center gap-1.5"><Users className="w-4 h-4"/> {editingCell.teacher}</span>
                <span className="bg-white px-2 py-1 rounded text-indigo-600 border border-indigo-100">{editingCell.time} 타임</span>
              </div>

              <div>
                <label className="block text-sm font-bold text-gray-700 mb-2">스케줄 속성</label>
                <div className="grid grid-cols-3 gap-2">
                  <button type="button" onClick={() => setEditingCell(p => ({...p, type: 'booked', status: p.status === 'none' ? '예약됨' : p.status}))} className={`py-2.5 rounded-xl border-2 text-sm font-bold transition-all ${editingCell.type === 'booked' ? 'bg-indigo-50 text-indigo-700 border-indigo-600 shadow-sm' : 'bg-white text-gray-500 border-gray-200 hover:border-gray-300'}`}>
                    예약
                  </button>
                  <button type="button" onClick={() => setEditingCell(p => ({...p, type: 'empty', status: 'none', name: '', phone: ''}))} className={`py-2.5 rounded-xl border-2 text-sm font-bold transition-all ${editingCell.type === 'empty' ? 'bg-pink-50 text-pink-700 border-pink-400 shadow-sm' : 'bg-white text-gray-500 border-gray-200 hover:border-gray-300'}`}>
                    빈자리
                  </button>
                  <button type="button" onClick={() => setEditingCell(p => ({...p, type: 'lunch', status: 'none', name: '', phone: ''}))} className={`py-2.5 rounded-xl border-2 text-sm font-bold transition-all ${editingCell.type === 'lunch' ? 'bg-rose-50 text-rose-800 border-rose-900 shadow-sm' : 'bg-white text-gray-500 border-gray-200 hover:border-gray-300'}`}>
                    점심/휴식
                  </button>
                </div>
              </div>

              {editingCell.type === 'booked' && (
                <div className="space-y-4 pt-2 border-t border-gray-100">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-sm font-bold text-gray-700 mb-1.5">학생 이름</label>
                      <input 
                        type="text" required 
                        value={editingCell.name || ''} 
                        onChange={e => setEditingCell(p => ({...p, name: e.target.value}))} 
                        className="w-full px-4 py-2.5 border-2 border-gray-200 rounded-xl focus:border-indigo-500 focus:ring-0 outline-none font-medium"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-bold text-gray-700 mb-1.5">연락처 뒷자리</label>
                      <input 
                        type="text" maxLength={4} 
                        value={editingCell.phone || ''} 
                        onChange={e => {
                          const val = e.target.value.replace(/[^0-9]/g, '');
                          setEditingCell(p => ({...p, phone: val}));
                        }} 
                        className="w-full px-4 py-2.5 border-2 border-gray-200 rounded-xl focus:border-indigo-500 focus:ring-0 outline-none font-medium tracking-widest"
                      />
                    </div>
                  </div>

                  <div className="pt-2">
                     <label className="block text-sm font-bold text-gray-700 mb-2">실시간 진행 상태</label>
                     <div className="grid grid-cols-5 gap-1.5">
                       {['예약됨', '대기중', '진행중', '종료', '기타'].map(status => (
                         <button 
                           key={status}
                           type="button" 
                           onClick={() => setEditingCell(p => ({...p, status}))}
                           className={`py-2 rounded-lg text-[12px] font-bold border-2 transition-all ${
                             editingCell.status === status 
                              ? (status === '진행중' ? 'bg-blue-50 border-blue-500 text-blue-700' : 
                                 status === '대기중' ? 'bg-emerald-50 border-emerald-500 text-emerald-700' :
                                 status === '기타' ? 'bg-orange-50 border-orange-500 text-orange-700' :
                                 'bg-gray-100 border-gray-500 text-gray-700')
                              : 'bg-white border-gray-200 text-gray-400 hover:bg-gray-50'
                           }`}
                         >
                           {status}
                         </button>
                       ))}
                     </div>
                  </div>
                  
                  <div className="pt-2">
                    <label className="block text-sm font-bold text-gray-700 mb-1.5 flex justify-between">
                      <span>상세 사유 기록 (메모)</span>
                      {editingCell.status === '기타' && <span className="text-xs text-orange-500">※ 취소/변경 사유를 적어주세요</span>}
                    </label>
                    <textarea 
                      rows={2}
                      value={editingCell.memo || ''}
                      onChange={e => setEditingCell(p => ({...p, memo: e.target.value}))}
                      placeholder="특이사항 메모 입력..."
                      className="w-full px-3 py-2 border-2 border-gray-200 rounded-xl focus:border-indigo-500 focus:ring-0 outline-none text-sm resize-none"
                    />
                  </div>
                </div>
              )}

              <div className="pt-4 flex gap-3">
                <button type="button" onClick={() => setEditingCell(null)} className="flex-1 py-3.5 bg-gray-100 text-gray-700 font-bold rounded-xl hover:bg-gray-200 transition-colors">
                  취소
                </button>
                <button type="submit" className="flex-1 py-3.5 bg-indigo-600 text-white font-bold rounded-xl hover:bg-indigo-700 transition-colors shadow-lg shadow-indigo-200 flex justify-center items-center gap-2">
                  <Save className="w-5 h-5" /> 내용 저장하기
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* --- 토스트 알림 --- */}
      {toast && (
        <div className={`fixed bottom-6 right-6 px-6 py-4 rounded-2xl shadow-2xl flex items-center gap-3 z-[60] animate-in slide-in-from-bottom-5 ${toast.isError ? 'bg-red-600 text-white' : 'bg-gray-900 text-white'}`}>
          <CheckCircle size={20} className={toast.isError ? 'text-red-200' : 'text-emerald-400'} />
          <span className="font-bold">{toast.msg}</span>
        </div>
      )}
    </div>
  );
}
