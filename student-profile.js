(function () {
  'use strict';
  window.AB_SAVE_STUDENT_NAMES = async function (db, user, firstName, lastName) {
    const first = String(firstName || '').trim().replace(/\s+/g, ' ');
    const last = String(lastName || '').trim().replace(/\s+/g, ' ');
    if (!first || !last) throw new Error('أدخل الاسم واللقب قبل المتابعة.');
    if (first.length > 40 || last.length > 40) throw new Error('الاسم واللقب يجب ألا يتجاوز كل منهما 40 حرفاً.');

    const fullName = `${first} ${last}`;
    if (fullName.length > 80) throw new Error('الاسم الكامل يجب ألا يتجاوز 80 حرفاً.');
    const metadata = {
      ...(user?.user_metadata || {}),
      full_name: fullName,
      first_name: first,
      last_name: last
    };
    const { data, error } = await db.auth.updateUser({ data: metadata });
    if (error) throw error;
    const updatedUser = data?.user || { ...user, user_metadata: metadata };

    // Keep a structured profile copy when the profiles table is available.
    // Auth metadata remains the fallback source if an older database schema lacks these columns.
    let branch = updatedUser.user_metadata?.branch || user?.user_metadata?.branch || 'غير محدد';
    try {
      const existing = await db.from('profiles').select('branch').eq('id', updatedUser.id).maybeSingle();
      if (!existing.error && existing.data?.branch) branch = existing.data.branch;
    } catch (_) {}

    const extended = { id: updatedUser.id, full_name: fullName, first_name: first, last_name: last, branch };
    let profileSaved = false;
    try {
      const result = await db.from('profiles').upsert(extended, { onConflict: 'id' });
      if (!result.error) profileSaved = true;
      else {
        console.warn('ADAM BAC DZ: تعذرت مزامنة الاسم واللقب مع أعمدة الملف الشخصي، ستبقى محفوظة في بيانات الحساب.', result.error);
        const fallback = await db.from('profiles').upsert({ id: updatedUser.id, full_name: fullName, branch }, { onConflict: 'id' });
        profileSaved = !fallback.error;
        if (fallback.error) console.warn('ADAM BAC DZ profile fallback:', fallback.error);
      }
    } catch (profileError) {
      console.warn('ADAM BAC DZ profile sync:', profileError);
    }
    return { user: updatedUser, profileSaved, fullName };
  };
})();
