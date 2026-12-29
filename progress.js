(async()=>{
  'use strict';
  const root=document.getElementById('progressApp');
  const $=(selector,scope=root)=>scope.querySelector(selector);
  const esc=value=>String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const localDate=date=>`${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
  const parseDate=value=>new Date(`${value}T12:00:00`);
  const fmtDate=value=>new Intl.DateTimeFormat('ar-DZ',{weekday:'long',day:'numeric',month:'long',year:'numeric'}).format(parseDate(value));
  const fmtMonth=date=>new Intl.DateTimeFormat('ar-DZ',{month:'long',year:'numeric'}).format(date);
  const fmtNum=value=>new Intl.NumberFormat('ar-DZ').format(value);
  const readLocal=(key,fallback)=>{try{return JSON.parse(localStorage.getItem(key))??fallback}catch{return fallback}};
  const countTruthy=map=>Object.values(map||{}).filter(Boolean).length;
  const asObject=value=>value&&typeof value==='object'&&!Array.isArray(value)?value:{};
  const asArray=value=>Array.isArray(value)?value:[];
  const minutesLabel=seconds=>{const minutes=Math.round(Math.max(0,seconds||0)/60);if(minutes<60)return `${fmtNum(minutes)} د`;const hours=Math.floor(minutes/60),rest=minutes%60;return rest?`${fmtNum(hours)} س ${fmtNum(rest)} د`:`${fmtNum(hours)} س`};

  try{
    if(!window.supabase?.createClient||!window.ADAM_SUPABASE_URL||!window.ADAM_SUPABASE_ANON_KEY)throw new Error('تعذر الاتصال بخدمة الحساب.');
    const db=window.supabase.createClient(window.ADAM_SUPABASE_URL,window.ADAM_SUPABASE_ANON_KEY);
    const {data:sessionData,error:sessionError}=await db.auth.getSession();
    const user=sessionData?.session?.user;
    if(sessionError||!user){location.replace('index.html');return;}

    if(!window.abStudy)throw new Error('تعذر تحميل بيانات تقدّم الدروس.');
    abStudy.init(db,user.id);
    const branch=await window.AB_GET_STUDENT_BRANCH(db,user);
    const stream=window.AB_STREAMS[branch]||window.AB_STREAMS.sci;
    const subjects=window.AB_GET_STREAM_SUBJECTS(window.AB_SUBJECTS||[],branch);
    const thirdLanguage=readLocal(`ab_third_language_${user.id}`,'');
    if(thirdLanguage){const third=subjects.find(s=>s.id==='thirdlang');if(third)third.name=`اللغة ${thirdLanguage}`;}

    // Lesson progress uses the same per-student store as lessons.html.
    const done=asObject(abStudy.get('done',{}));
    const videoDone=asObject(abStudy.get('videoDone',{}));
    const summaryRead=asObject(abStudy.get('summaryRead',{}));
    const completedUnits=countTruthy(done),completedVideos=countTruthy(videoDone),readSummaries=countTruthy(summaryRead);
    const totalUnits=subjects.reduce((sum,subject)=>sum+(subject.units?.length||0),0);
    const totalVideos=subjects.reduce((sum,subject)=>sum+(subject.units||[]).length,0);
    const overallPercent=totalUnits?Math.round(completedUnits/totalUnits*100):0;
    const xp=completedUnits*100+completedVideos*15+readSummaries*5;
    const level=Math.floor(xp/300)+1,levelProgress=xp%300,levelPercent=Math.round(levelProgress/300*100);

    // BAC subjects are stored by the archive page through kit.js, under ab_*_USER_ID.
    const savedRaw=readLocal(`ab_saved_${user.id}`,[]);
    const solved=asObject(readLocal(`ab_solved_${user.id}`,{}));
    const savedCount=Array.isArray(savedRaw)?savedRaw.length:Object.keys(asObject(savedRaw)).length;
    const scores=Object.values(solved).map(Number).filter(n=>Number.isFinite(n)&&n>=0&&n<=20);
    const solvedCount=scores.length;
    const average=scores.length?(scores.reduce((sum,n)=>sum+n,0)/scores.length):null;

    const today=new Date(),todayISO=localDate(today),monthStart=new Date(today.getFullYear(),today.getMonth(),1);
    const historyStart=new Date(today.getFullYear(),today.getMonth()-11,1);
    const dbStart=localDate(historyStart);
    let cloudRows=[];
    try{
      const result=await db.from('study_time').select('seconds,day,subject').eq('user_id',user.id).gte('day',dbStart).lte('day',todayISO).order('day',{ascending:true}).limit(1500);
      if(!result.error&&Array.isArray(result.data))cloudRows=result.data;
      else if(result.error)console.warn('تعذر قراءة سجل وقت الدراسة:',result.error.message);
    }catch(error){console.warn('تعذر تحميل سجل النشاط:',error);}

    // Merge cloud history with locally saved daily timers without double-counting.
    const studyByDay={};
    const ensureDay=day=>studyByDay[day]||(studyByDay[day]={subjects:{},seconds:0,sessions:0});
    cloudRows.forEach(row=>{
      if(!row?.day)return;
      const day=ensureDay(String(row.day));
      const subject=String(row.subject||'دراسة');
      day.subjects[subject]=Math.max(day.subjects[subject]||0,Number(row.seconds)||0);
    });
    for(let date=new Date(historyStart);date<=today;date.setDate(date.getDate()+1)){
      const key=localDate(date),local=asObject(readLocal(`ab_time_${key}_${user.id}`,{}));
      Object.entries(local).forEach(([subject,seconds])=>{
        const day=ensureDay(key);day.subjects[subject]=Math.max(day.subjects[subject]||0,Number(seconds)||0);
      });
    }
    Object.values(studyByDay).forEach(day=>{
      const values=Object.values(day.subjects).filter(seconds=>seconds>0);
      day.seconds=values.reduce((sum,seconds)=>sum+seconds,0);
      day.sessions=values.length;
    });

    const weekStart=new Date(today);weekStart.setDate(today.getDate()-6);
    const weeklyBySubject={};let weeklySeconds=0,activeDaysWeek=0;
    Object.entries(studyByDay).forEach(([dayKey,day])=>{
      const date=parseDate(dayKey);
      if(date>=weekStart&&date<=today){
        weeklySeconds+=day.seconds;
        if(day.seconds>0)activeDaysWeek++;
        Object.entries(day.subjects).forEach(([subject,seconds])=>{weeklyBySubject[subject]=(weeklyBySubject[subject]||0)+seconds;});
      }
    });

    let selectedDate=todayISO;
    let calendarMonth=new Date(today.getFullYear(),today.getMonth(),1);

    const pageMarkup=`
      <div class="pg-topline">
        <div class="pg-topline-label"><span class="pg-clock" aria-hidden="true">◷</span><span>رحلتك نحو البكالوريا · تقدّمك يُسجَّل مع كل خطوة</span></div>
        <span class="pg-date">${esc(fmtDate(todayISO))}</span>
      </div>
      <header class="pg-heading">
        <div><h1>تقدّمي</h1><p>تابع إنجازك، راقب نشاطك، واكتشف المواد التي تستحق مزيداً من المراجعة.</p></div>
        <span class="pg-branch">شعبة ${esc(stream.label)}</span>
      </header>
      <section class="pg-summary" aria-label="ملخص التقدّم">
        <div class="pg-summary-item"><div><small>فيديوهات أكملتها</small><strong id="pgVideosValue">${fmtNum(completedVideos)}</strong></div><span class="pg-summary-unit">فيديو</span></div>
        <div class="pg-summary-item"><div><small>مراجعة هذا الأسبوع</small><strong id="pgWeekValue">${esc(minutesLabel(weeklySeconds))}</strong></div><span class="pg-summary-unit">آخر 7 أيام</span></div>
      </section>
      <section class="pg-panel pg-video-panel">
        <div class="pg-panel-head"><div><h2>تقدّمك في الفيديوهات</h2><p>الفيديوهات التي علّمتها كمكتملة داخل الدروس.</p></div><button class="pg-link" type="button" data-go="lessons.html">كل المواد</button></div>
        <div class="pg-video-row"><span>إنجاز الفيديوهات التعليمية</span><span class="pg-video-count">${fmtNum(completedVideos)} / ${fmtNum(totalVideos)}</span></div>
        <div class="pg-track" role="progressbar" aria-label="نسبة إكمال الفيديوهات" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${totalVideos?Math.round(completedVideos/totalVideos*100):0}"><div class="pg-fill" style="width:${totalVideos?Math.min(100,completedVideos/totalVideos*100):0}%"></div></div>
        <div class="pg-video-foot"><span>${fmtNum(totalVideos?Math.round(completedVideos/totalVideos*100):0)}% من فيديوهات شعبتك</span><span>${fmtNum(totalUnits)} وحدة متاحة</span></div>
      </section>
      <div class="pg-cards-row">
        <section class="pg-panel">
          <div class="pg-panel-head"><div><h2>مواضيع البكالوريا</h2><p>نتائج تدريبك ومحفوظاتك.</p></div><button class="pg-link" type="button" data-go="bac.html">عرض</button></div>
          <div class="pg-bac-stats">
            <div class="pg-stat pg-stat--green"><div class="pg-stat-top"><span>تم حلها</span><span class="pg-stat-icon">✓</span></div><strong>${fmtNum(solvedCount)}</strong><small>موضوع مسجّل</small></div>
            <div class="pg-stat pg-stat--gold"><div class="pg-stat-top"><span>محفوظة</span><span class="pg-stat-icon">♧</span></div><strong>${fmtNum(savedCount)}</strong><small>موضوع في المحفوظات</small></div>
            <div class="pg-stat pg-stat--blue"><div class="pg-stat-top"><span>المعدل</span><span class="pg-stat-icon">◉</span></div><strong>${average===null?'—':fmtNum(average.toFixed(1))}</strong><small>/20</small></div>
          </div>
        </section>
        <section class="pg-panel">
          <div class="pg-panel-head"><div><h2>مستواي</h2><p>تُكتسب النقاط عند إتمام الوحدات والفيديوهات والملخصات.</p></div></div>
          <div class="pg-level">
            <div class="pg-level-badge"><small>LV</small><strong>${fmtNum(level)}</strong></div>
            <div class="pg-level-content">
              <div class="pg-level-title"><strong>مستواي الدراسي</strong><span>${fmtNum(xp)} XP</span></div>
              <div class="pg-level-meta">${fmtNum(levelProgress)} XP من 300 · ${fmtNum(300-levelProgress)} XP للمستوى ${fmtNum(level+1)}</div>
              <div class="pg-track" role="progressbar" aria-label="التقدم إلى المستوى التالي" aria-valuemin="0" aria-valuemax="300" aria-valuenow="${levelProgress}"><div class="pg-fill" style="width:${levelPercent}%"></div></div>
              <div class="pg-level-foot"><span>إجمالي النقاط ${fmtNum(xp)} XP</span><span>${fmtNum(levelPercent)}%</span></div>
            </div>
          </div>
        </section>
      </div>
      <div class="pg-lower-grid">
        <section class="pg-panel pg-calendar-panel">
          <div class="pg-calendar-head"><h2>الشهر</h2><div class="pg-month-nav"><button type="button" id="pgPrevMonth" aria-label="الشهر السابق">‹</button><strong id="pgMonthLabel"></strong><button type="button" id="pgNextMonth" aria-label="الشهر التالي" disabled>›</button></div></div>
          <div class="pg-weekdays" aria-hidden="true"><span>سبت</span><span>أحد</span><span>إثنين</span><span>ثلاثاء</span><span>أربعاء</span><span>خميس</span><span>جمعة</span></div>
          <div class="pg-calendar-grid" id="pgCalendarGrid" aria-label="تقويم النشاط الدراسي"></div>
          <div class="pg-calendar-legend"><span class="pg-legend-item"><i class="pg-legend-dot high"></i> +70 دقيقة</span><span class="pg-legend-item"><i class="pg-legend-dot mid"></i> 40–69 دقيقة</span><span class="pg-legend-item"><i class="pg-legend-dot low"></i> أقل من 40 دقيقة</span></div>
          <p class="pg-note">يعرض التقويم أيام الدراسة المسجّلة في حسابك أو على هذا الجهاز.</p>
        </section>
        <section class="pg-panel">
          <div class="pg-panel-head"><div><h2>تفاصيل اليوم</h2><p class="pg-detail-date" id="pgDetailDate">${esc(fmtDate(selectedDate))}</p></div></div>
          <div class="pg-detail-grid" id="pgDetailGrid"></div>
        </section>
      </div>
      <div class="pg-lower-grid">
        <section class="pg-panel">
          <div class="pg-panel-head"><div><h2>التقدّم حسب المادة</h2><p>الوحدات التي أنهيتها من كل مادة.</p></div></div>
          <div class="pg-subject-list" id="pgSubjectProgress"></div>
        </section>
        <section class="pg-panel">
          <div class="pg-panel-head"><div><h2>هذا الأسبوع</h2><p>${fmtNum(activeDaysWeek)} أيام بنشاط مسجّل خلال آخر 7 أيام.</p></div></div>
          <div class="pg-week-list" id="pgWeeklySubjects"></div>
        </section>
      </div>
      <p class="pg-note">تُحدَّث الأرقام بحسب النشاط الذي تسجّله في المنصة. قد لا تظهر الجلسات غير المحفوظة بعد في سجل التقويم.</p>
    `;
    root.innerHTML=pageMarkup;

    const subjectProgress=subjects.map(subject=>{
      const units=subject.units||[];
      const completed=units.reduce((sum,_unit,index)=>sum+(done[`${subject.id}|${index}`]?1:0),0);
      return {name:subject.name,completed,total:units.length,percent:units.length?Math.round(completed/units.length*100):0};
    });
    $('#pgSubjectProgress').innerHTML=subjectProgress.map(item=>`
      <div class="pg-subject-row"><div class="pg-subject-top"><strong>${esc(item.name)}</strong><span>${fmtNum(item.completed)} / ${fmtNum(item.total)}</span></div><div class="pg-track" role="progressbar" aria-label="تقدم ${esc(item.name)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${item.percent}"><div class="pg-fill" style="width:${item.percent}%"></div></div></div>
    `).join('')||'<div class="pg-empty">لا توجد مواد متاحة لهذه الشعبة حالياً.</div>';

    const weekEntries=Object.entries(weeklyBySubject).filter(([,seconds])=>seconds>0).sort((a,b)=>b[1]-a[1]);
    const weekMax=weekEntries.length?Math.max(...weekEntries.map(([,seconds])=>seconds)):0;
    $('#pgWeeklySubjects').innerHTML=weekEntries.length?weekEntries.slice(0,7).map(([name,seconds])=>`
      <div class="pg-week-row"><strong class="pg-week-name">${esc(name)}</strong><span class="pg-week-time">${esc(minutesLabel(seconds))}</span><span class="pg-week-track"><span style="width:${weekMax?seconds/weekMax*100:0}%"></span></span></div>
    `).join(''):'<div class="pg-empty">لم تُسجّل جلسات مراجعة خلال آخر 7 أيام. ابدأ من البرنامج اليومي لتظهر هنا.</div>';

    function drawCalendar(){
      const year=calendarMonth.getFullYear(),month=calendarMonth.getMonth();
      $('#pgMonthLabel').textContent=fmtMonth(calendarMonth);
      const first=new Date(year,month,1),daysInMonth=new Date(year,month+1,0).getDate();
      const offset=(first.getDay()+1)%7;
      let html='';
      for(let i=0;i<offset;i++)html+='<span class="pg-day empty" aria-hidden="true"></span>';
      for(let day=1;day<=daysInMonth;day++){
        const dateKey=localDate(new Date(year,month,day));
        const dayData=studyByDay[dateKey]||{seconds:0,subjects:{},sessions:0};
        const mins=dayData.seconds/60;
        const tone=mins<=0?'no-activity':mins<40?'low':mins<70?'mid':'high';
        const classes=['pg-day',tone,dateKey===selectedDate?'selected':'',dateKey===todayISO?'today':''].filter(Boolean).join(' ');
        html+=`<button type="button" class="${classes}" data-day="${dateKey}" aria-pressed="${dateKey===selectedDate}" aria-label="${esc(fmtDate(dateKey))}، ${mins>0?esc(minutesLabel(dayData.seconds)):'لا يوجد نشاط مسجّل'}" title="${mins>0?esc(minutesLabel(dayData.seconds)):'لا يوجد نشاط مسجّل'}">${day}</button>`;
      }
      $('#pgCalendarGrid').innerHTML=html;
      $('#pgPrevMonth').disabled=calendarMonth.getFullYear()===historyStart.getFullYear()&&calendarMonth.getMonth()===historyStart.getMonth();
      $('#pgNextMonth').disabled=calendarMonth.getFullYear()===today.getFullYear()&&calendarMonth.getMonth()===today.getMonth();
    }

    function drawDayDetails(){
      const day=studyByDay[selectedDate]||{seconds:0,subjects:{},sessions:0};
      const activeSubjects=Object.entries(day.subjects||{}).filter(([,seconds])=>seconds>0).sort((a,b)=>b[1]-a[1]);
      $('#pgDetailDate').textContent=fmtDate(selectedDate);
      $('#pgDetailGrid').innerHTML=`
        <div class="pg-detail-card"><span>وقت الدراسة</span><strong>${esc(minutesLabel(day.seconds))}</strong><em>في هذا اليوم</em></div>
        <div class="pg-detail-card"><span>مواد راجعتها</span><strong>${fmtNum(activeSubjects.length)}</strong><em>مواد بنشاط مسجّل</em></div>
        <div class="pg-detail-card"><span>جلسات مسجلة</span><strong>${fmtNum(day.sessions||0)}</strong><em>مادة / جلسة</em></div>
        <div class="pg-detail-card"><span>الوحدات المكتملة</span><strong>${fmtNum(completedUnits)}</strong><em>إجمالي وحداتك حتى الآن</em></div>
      `;
    }

    $('#pgCalendarGrid').addEventListener('click',event=>{
      const button=event.target.closest('[data-day]');if(!button)return;
      selectedDate=button.dataset.day;drawCalendar();drawDayDetails();
    });
    $('#pgPrevMonth').addEventListener('click',()=>{calendarMonth=new Date(calendarMonth.getFullYear(),calendarMonth.getMonth()-1,1);drawCalendar();});
    $('#pgNextMonth').addEventListener('click',()=>{calendarMonth=new Date(calendarMonth.getFullYear(),calendarMonth.getMonth()+1,1);drawCalendar();});
    root.addEventListener('click',event=>{const button=event.target.closest('[data-go]');if(button)location.href=button.dataset.go;});
    drawCalendar();drawDayDetails();
  }catch(error){
    console.error('ADAM BAC DZ progress page:',error);
    root.innerHTML=`<section class="pg-panel"><h2 style="margin-top:0;color:var(--pg-text)">تعذر تحميل تقدّمك</h2><p style="color:var(--pg-muted);font-size:12px">${esc(error?.message||'حدث خطأ غير متوقع.')}<br>تحقق من الاتصال ثم أعد تحميل الصفحة.</p><a class="pg-link" href="progress.html">إعادة المحاولة</a></section>`;
  }
})();
