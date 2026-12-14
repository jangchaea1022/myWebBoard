// 환경변수 불러오기
require('dotenv').config();
// express 모듈
const express = require('express');
// path 모듈
const path = require('path');
// crypto 모듈
const crypto = require('crypto');

// 서버 생성
const app = express();
// 포트 설정
const PORT = Number(process.env.PORT) || 3000;

/*app.get('/', (req,res) => {
    res.status(200);
    res.send('myWebBoard');
});*/
// 뷰 엔진 설정
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

// 정적 파일 서비스 설정
app.use(express.static(path.join(__dirname, 'public')));

// 바디파서
app.use(express.json()); // application/json 파싱
app.use(express.urlencoded({extended:true})); // application/x-www-form-urlencoded 파싱 

// 세션 설정
const session = require('express-session');
app.use( session({
    secret: crypto.randomBytes(32).toString('hex'),
    resave: false,
    saveUninitialized: true,
    cookie: {
        maxAge: 1000*60*60*24
    }
}));

// 회원정보 변경에 따른 로그인 세션 확인
app.use(async(req,res,next)=>{

    if( !req.session.userid ) {
        return next();
    }

    try {
        const dbConn = require('./db/dbConnect');

        let sql = 'select userid, name, passwd, reg_date from user where userid=?';

        let [rows] = await dbConn.execute(sql, [
            req.session.userid
        ]);

        let stamp = '';

        if( rows.length > 0 ) {
            stamp = crypto.createHash('sha256')
                .update(JSON.stringify([
                    rows[0].userid,
                    rows[0].passwd,
                    rows[0].reg_date
                ]))
                .digest('hex');
        }

        if( stamp == '' || stamp !== req.session.authStamp ) {
            return req.session.destroy((err)=>{

                if( err ) {
                    return res.status(500).send('세션 종료 오류');
                }

                return res.send("<script>location.href='/users/login';</script>");
            });
        }

        req.session.name = rows[0].name;

        next();

    } catch(err) {
        return res.status(503).send('회원 인증 확인 중 오류가 발생했습니다.');
    }
});

app.get('/', (req,res) => {
    if( !req.session.userid ) {
        return res.send("<script>location.href='/users/login';</script>");
    }
    return res.send("<script>location.href='/board/list';</script>");
});

// 라우터 미들웨어 등록
app.use('/users', require('./routes/userRoutes'));
app.use('/board', require('./routes/boardRoutes'));

// 서버 실행
app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server is running on port:${PORT}` );
});