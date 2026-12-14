// express module 불러오기
const express = require('express');
const crypto = require('crypto');
//const { useId } = require('react');
// 라우터 생성
const router = express.Router();
// 로그인 여부 확인
function loginRequired(req, res, next) {
    if( !req.session.userid ) {
        return res.send("<script>location.href='/users/login';</script>");
    }

    next();
}

// 회원정보 변경 요청 확인용 토큰
function memberToken(req) {
    if( !req.session.memberToken ) {
        req.session.memberToken = crypto.randomBytes(32).toString('hex');
    }

    return req.session.memberToken;
}

// 회원정보 변경 요청 검사
function checkToken(req, res, next) {
    if( !req.body || !req.session.memberToken ||
        req.body.token !== req.session.memberToken ) {
        return res.status(403).send('잘못된 요청입니다.');
    }

    next();
}
// 라우팅 설정
router.route('/reg')
.get((req,res)=>{
    res.render('register');
})
.post(async(req,res)=>{
     // post data 얻기
     const {userid, passwd, name, email} = req.body;
     if( !userid || !passwd || !name || !email ) {
        return res.status(400).send('필수값이 입력되지 않았습니다.');
     }
     // mysql 모듈 불러오기
     const dbConn = require('../db/dbConnect');
     // 아이디 중복 여부 확인
     try{
        let sql = `select * from user where userid='${userid}'`;
        let [rows] = await dbConn.query(sql);
        if( rows.length > 0 ) {
            console.error('중복 아이디');
            return res.render('register_res', {error: true, msg: '이미 사용중인 아이디 입니다.'});
        }
     } catch(err) {
        console.error('쿼리 실행 오류:', err);
        return res.status(400).send('쿼리 실행 오류');
     }
     // 사용자 추가
     try{
        let sql = `insert into user values('${userid}', password('${passwd}'), '${name}', '${email}', now())`;
        let [results] = await dbConn.query(sql);
        console.log('사용자 등록 성공:', results);
        return res.render('register_res', {error:false, name: name});
     } catch(err) {
      console.error('쿼리 실행 오류:', err);
      return res.status(400).send('쿼리 실행 오류');
     }
});

// 라우팅 설정
router.route('/login')
.get((req,res)=>{
    res.render('login');
})
.post(async(req,res)=>{
   // post data 얻기
     const {userid, passwd} = req.body;
     if( !userid || !passwd ) {
        return res.status(400).send('필수값이 입력되지 않았습니다.');
     }
     // mysql 모듈 불러오기
     const dbConn = require('../db/dbConnect');
     // 사용자 확인
     try{
        let sql = 'select * from user where userid=? and passwd=password(?)';
        let [rows] = await dbConn.execute(sql, [userid, passwd]);
        if( rows.length == 0 ) {
            console.error('로그인 오류');
            return res.render('login_res', {error: true, msg: '아이디 또는 비밀번호가 일치하지 않습니다.'});
        }
        console.log('사용자 로그인:', userid);
        let name = rows[0].name;

// 로그인 세션 재생성
return req.session.regenerate((err)=>{

    if( err ) {
        return res.status(500).send('로그인 처리 오류');
    }

    // 세션에 인증 정보 저장
    req.session.userid = rows[0].userid;
    req.session.name = name;

    req.session.authStamp = crypto.createHash('sha256')
        .update(JSON.stringify([
            rows[0].userid,
            rows[0].passwd,
            rows[0].reg_date
        ]))
        .digest('hex');

    return res.render('login_res', {
        error: false,
        name: name
    });
});
     } catch(err) {
        console.error('쿼리 실행 오류:', err);
        return res.status(400).send('쿼리 실행 오류');
     }
});

// 회원정보 조회
router.route('/info')
.get(async(req,res)=>{
    let userid = req.session.userid;

    if( !userid ) {
        return res.send("<script>location.href='/users/login';</script>");
    }

    const dbConn = require('../db/dbConnect');

    try {
        let sql = 'select userid, name, email, reg_date from user where userid=?';
        let [rows] = await dbConn.execute(sql, [userid]);

        if( rows.length == 0 ) {
            return res.send("<script>location.href='/users/logout';</script>");
        }

        return res.render('info', {user: rows[0]});

    } catch(err) {
        console.error('쿼리 실행 오류:', err);
        return res.status(400).send('쿼리 실행 오류');
    }
});

// 회원정보 수정
router.route('/edit')
.get(loginRequired, async(req,res)=>{

    const dbConn = require('../db/dbConnect');
    let userid = req.session.userid;

    try {
        let sql = 'select userid, name, email from user where userid=?';
        let [rows] = await dbConn.execute(sql, [userid]);

        if( rows.length == 0 ) {
            return res.send("<script>location.href='/users/logout';</script>");
        }

        return res.render('userEdit', {
            user: rows[0],
            token: memberToken(req)
        });

    } catch(err) {
        console.error('쿼리 실행 오류:', err);
        return res.status(400).send('쿼리 실행 오류');
    }
})
.post(loginRequired, checkToken, async(req,res)=>{

    const {name, email} = req.body;
    let userid = req.session.userid;

    if( typeof name !== 'string' ||
        typeof email !== 'string' ||
        name.trim() == '' ||
        name.trim().length > 20 ||
        email.length > 50 ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ) {

        return res.send("<script>alert('이름과 이메일을 확인해 주세요.');history.go(-1);</script>");
    }

    const dbConn = require('../db/dbConnect');

    try {
        let sql = 'update user set name=?, email=? where userid=?';
        await dbConn.execute(sql, [
            name.trim(),
            email.trim(),
            userid
        ]);

        // 변경된 이름을 세션에도 반영
        req.session.name = name.trim();

        return res.send("<script>alert('회원정보가 수정되었습니다.');location.href='/users/info';</script>");

    } catch(err) {
        console.error('쿼리 실행 오류:', err);
        return res.status(400).send('쿼리 실행 오류');
    }
});

// 비밀번호 변경
router.route('/password')
.get(loginRequired, (req,res)=>{

    return res.render('passwordEdit', {
        token: memberToken(req)
    });

})
.post(loginRequired, checkToken, async(req,res)=>{

    const {passwd, newPasswd, confirmPasswd} = req.body;
    let userid = req.session.userid;

    if( typeof passwd !== 'string' ||
        typeof newPasswd !== 'string' ||
        typeof confirmPasswd !== 'string' ||
        passwd == '' ) {

        return res.send("<script>alert('모든 항목을 입력해 주세요.');history.go(-1);</script>");
    }

    // 새 비밀번호 길이 확인
    if( newPasswd.length < 8 || newPasswd.length > 128 ) {
        return res.send("<script>alert('새 비밀번호는 8~128자로 입력해 주세요.');history.go(-1);</script>");
    }

    // 새 비밀번호 확인
    if( newPasswd !== confirmPasswd ) {
        return res.send("<script>alert('새 비밀번호가 일치하지 않습니다.');history.go(-1);</script>");
    }

    if( passwd === newPasswd ) {
        return res.send("<script>alert('기존 비밀번호와 다른 비밀번호를 입력해 주세요.');history.go(-1);</script>");
    }

    const dbConn = require('../db/dbConnect');

    try {
        // 현재 비밀번호가 일치하는 회원만 변경
        let sql = 'update user set passwd=password(?) where userid=? and passwd=password(?)';

        let [results] = await dbConn.execute(sql, [
            newPasswd,
            userid,
            passwd
        ]);

        if( results.affectedRows == 0 ) {
            return res.send("<script>alert('현재 비밀번호가 일치하지 않습니다.');history.go(-1);</script>");
        }

        // 비밀번호 변경 후 로그인 세션 종료
        return req.session.destroy((err)=>{

            if( err ) {
                return res.status(500).send('비밀번호는 변경되었으나 세션 종료 중 오류가 발생했습니다.');
            }

            return res.send("<script>alert('비밀번호가 변경되었습니다. 다시 로그인해 주세요.');location.href='/users/login';</script>");
        });

      } catch(err) {
        console.error('쿼리 실행 오류:', err);
        return res.status(400).send('쿼리 실행 오류');
      }
   });

// 회원탈퇴
router.route('/withdraw')
.get(loginRequired, (req,res)=>{

    return res.render('withdraw', {
        token: memberToken(req)
    });

})
.post(loginRequired, checkToken, async(req,res)=>{

    const {passwd, agree} = req.body;
    let userid = req.session.userid;

    // 비밀번호 입력 및 탈퇴 동의 확인
    if( typeof passwd !== 'string' ||
        passwd == '' || agree !== 'yes' ) {

        return res.send("<script>alert('비밀번호 입력 및 탈퇴 동의가 필요합니다.');history.go(-1);</script>");
    }

    const dbConn = require('../db/dbConnect');
    let conn;

    try {
        conn = await dbConn.getConnection();

        // 트랜잭션 시작
        await conn.beginTransaction();

        // 현재 비밀번호 확인
        let sql = 'select userid from user where userid=? and passwd=password(?) for update';
        let [rows] = await conn.execute(sql, [userid, passwd]);

        if( rows.length == 0 ) {
            await conn.rollback();

            return res.send("<script>alert('현재 비밀번호가 일치하지 않습니다.');history.go(-1);</script>");
        }

        // 본인이 작성한 게시글 삭제
        sql = 'delete from board where userid=?';
        await conn.execute(sql, [userid]);

        // 회원정보 삭제
        sql = 'delete from user where userid=?';
        let [results] = await conn.execute(sql, [userid]);

        if( results.affectedRows !== 1 ) {
            throw new Error('회원 삭제 실패');
        }

        // 삭제 작업 완료
        await conn.commit();

        // 로그인 세션 종료
        return req.session.destroy((err)=>{

            if( err ) {
                return res.status(500).send('탈퇴는 완료되었으나 세션 종료 중 오류가 발생했습니다.');
            }

            return res.send("<script>alert('회원탈퇴가 완료되었습니다.');location.href='/users/login';</script>");
        });

    } catch(err) {

        // 오류 발생 시 삭제 작업 취소
        if( conn ) {
            try {
                await conn.rollback();
            } catch(rollbackErr) {
                console.error('롤백 오류');
            }
        }

        console.error('쿼리 실행 오류:', err);
        return res.status(400).send('회원탈퇴 처리 중 오류가 발생했습니다.');

    } finally {

        if( conn ) {
            conn.release();
        }
    }
});

// 로그아웃
router.route('/logout')
.get((req,res)=>{
    delete req.session.userid;
    delete req.session.name;
    delete req.session.field;
    delete req.session.keyword;
    delete req.session.sort;
    delete req.session.scope;
    delete req.session.authStamp;
    delete req.session.memberToken;

    return res.send("<script>location.href='/users/login';</script>");
});

module.exports = router