"""Reproduce the initial 61-table schema from an archived Markdown specification."""
import argparse
from pathlib import Path
import re

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("source", type=Path, help="Archived table specification")
parser.add_argument("output", type=Path, help="New scratch file for comparison")
args = parser.parse_args()
src, out = args.source, args.output
if out.exists():
    parser.error("Choose a new file to avoid overwriting an existing schema.")
sections=re.split(r'^### \d+\.\d+ ',src.read_text(encoding='utf-8'),flags=re.M)[1:]
names='Locale Currency ExchangeRateSnapshot SiteSetting GlossaryTerm Country File Sequence StatusLog Admin Role AdminRole AdminSession AuditLog TranslationTask User UserSession UserIdentity VerificationLog Consent AccountDeletion UserAddress MembershipLevel Membership Season Event EventScheduleItem EventMedia Registration Banner Partner ArticleCategory Article Page PageVersion AboutStat Base Leader ExpertSpecialty Expert CustomerService Message NewsletterSubscriber NotificationTemplate Notification NotificationDelivery ProductCategory Product ProductSku InventoryLog Order OrderItem Team Work WorkLike Favorite VoteCampaign VoteItem VoteRecord VoteDailyCounter EventResult'.split()
assert len(sections)==len(names)==61
snake=lambda n: re.sub(r'(?<!^)([A-Z])',r'_\1',n).lower()
enums={}; models=[]; inferred=[]
for sec,model in zip(sections,names):
 head=sec.splitlines()[0]; table=re.match(r'\w+',head).group(); fields={}; constraints=[]
 natural=re.search(r'自然键 `(\w+)`',head); composite=re.search(r'联合主键 `\((.*?)\)`',head)
 def add(n,t,extra=''):fields[n]=f'  {n} {t} {extra}'+(f' @map("{snake(n)}")' if snake(n)!=n else '')
 if not natural and not composite: add('id','String','@id @db.Char(26)')
 add('createdAt','DateTime','@default(now()) @db.DateTime(3)');add('updatedAt','DateTime','@updatedAt @db.DateTime(3)')
 if '[C]' in head:
  add('sort','Int','@default(0)'); add('version','Int','@default(0)')
  for n in ['createdBy','updatedBy']:add(n,'String?','@db.Char(26)')
  add('deletedAt','DateTime?','@db.DateTime(3)');add('translationMeta','Json?')
 for line in sec.splitlines():
  if not line.startswith('| `'):continue
  parts=re.split(r'(?<!\\)\|',line); ns=re.findall(r'`(\w+)`',parts[1]); typ=parts[2].strip();desc=parts[3]
  for n in ns:
   opt='可空' in typ
   if model=='User' and n in ['avatarFileId','realName','phoneCountryCode','phone','email','birthDate','occupation','region','country','guardianName','guardianPhone','guardianConsentAt']:opt=True
   if model=='Order' and n=='paymentMethod':typ='ENUM(`OFFLINE_WECHAT`,`OFFLINE_ALIPAY`,`BANK_TRANSFER`,`CASH`,`PAYPAL_MANUAL`,`OTHER`,`WECHAT_PAY`,`ALIPAY`,`PAYPAL`)';opt=True
   if typ=='Price':typ='INT' if n=='priceBase' else 'JSON';opt=not (model=='ProductSku' and n=='priceBase')
   extra=''; pt=''
   if 'ENUM' in typ:
    vals=re.findall(r'`([A-Z][A-Z_0-9]*)`',typ)
    if not vals:
     vals={'purpose':['AVATAR','REGISTRATION_ATTACHMENT','CONTENT_IMAGE','BANNER_IMAGE','QR_CODE','DOCUMENT','RESULT_IMPORT'],'scene':['LOGIN','REGISTER','RESET_PASSWORD','VERIFY_OLD','VERIFY_NEW','VERIFY_CONTACT','DELETE_ACCOUNT','BIND']}[n]
    pt=model+n[0].upper()+n[1:];enums[pt]=vals
   elif any(x in typ for x in ['JSON','LText','LRich']):pt='Json'
   elif 'DECIMAL' in typ:pt='Decimal';extra='@db.Decimal('+re.search(r'DECIMAL\((.*?)\)',typ).group(1)+')'
   elif 'DATETIME' in typ:pt='DateTime';extra='@db.DateTime(3)'
   elif 'DATE' in typ:pt='DateTime';extra='@db.Date'
   elif 'BOOL' in typ:pt='Boolean'
   elif 'BIGINT' in typ:pt='BigInt'
   elif 'INT' in typ:pt='Int';extra='@db.TinyInt' if 'TINYINT' in typ else ''
   elif 'FileRef' in typ:pt='String';extra='@db.Char(26)'
   elif re.search(r'(VARCHAR|CHAR)\(',typ):
    m=re.search(r'(VARCHAR|CHAR)\((\d+)\)',typ);pt='String';extra=f'@db.{"VarChar" if m[1]=="VARCHAR" else "Char"}({m[2]})'
   elif 'TEXT' in typ:pt='String';extra='@db.Text'
   else:
    inferred.append(table+'.'+n)
    if n.endswith('At') or n in ['validFrom','validTo']:pt='DateTime';extra='@db.DateTime(3)'
    elif n.endswith('Id') or n.endswith('By'):pt='String';extra='@db.Char(26)'
    else:
     sizes={'email':254,'phone':20,'phoneCountryCode':6,'leaderPhoneCountryCode':6,'leaderPhone':20,'ip':45,'lastLoginIp':45,'ua':255,'guardianName':50,'guardianPhone':20}
     assert n in sizes,(model,n,typ)
     pt='String';extra=f'@db.VarChar({sizes[n]})'
   if n in ['sort','version','failedLoginCount','charCount','viewCount','likeCount','favoriteCount','salesCount','voteCount','flaggedCount','total','attempts','currentVersion'] and not opt:extra+=' @default(0)'
   if model=='Locale' and n=='direction':extra+=' @default(LTR)'
   if model=='Event' and n=='registrationMode':extra+=' @default(CONTACT)'
   if model=='Event' and n=='feeUnit':extra+=' @default(PER_TEAM)'
   if '主键' in typ:extra+=' @id'
   if '唯一' in typ:extra+=' @unique'
   add(n,pt+('?' if opt else ''),extra)
 if composite:
  cs=[x.strip() for x in composite[1].split(',')]
  for n in cs:
   if n not in fields:add(n,'DateTime' if n=='voteDate' else 'String','@db.Date' if n=='voteDate' else '@db.Char(26)')
  constraints.append('  @@id(['+', '.join(cs)+'])')
 for line in sec.splitlines():
  if line.startswith(('索引：','唯一：')):
   for part in line.split('；'):
    unique=part.startswith('唯一：')
    for cols in re.findall(r'`\((.*?)\)`',part):
     cols=[c.strip() for c in cols.split(',')]
     assert all(c in fields for c in cols),(table,cols)
     constraints.append('  @@'+('unique' if unique else 'index')+'(['+', '.join(cols)+'])')
 if model in ['AdminSession','UserSession']:constraints+=['  @@index([familyId, revokedAt])','  @@index([expiresAt])']
 if model=='AdminSession':constraints+=['  @@index([adminId, revokedAt])']
 if model=='Admin': add('roles','AdminRole[]')
 if model=='Role': add('admins','AdminRole[]')
 if model=='AdminRole':
  add('admin','Admin','@relation(fields: [adminId], references: [id], onDelete: Restrict)')
  add('role','Role','@relation(fields: [roleId], references: [id], onDelete: Restrict)')
 models.append(f'model {model} {{\n'+'\n'.join(fields.values())+'\n'+'\n'.join(constraints)+f'\n  @@map("{table}")\n}}')
header='''generator client {
  provider = "prisma-client"
  output = "../src/generated/prisma"
  moduleFormat = "cjs"
}

datasource db {
  provider = "mysql"
}
'''
with out.open('x', encoding='utf-8') as fp:
 fp.write(header+'\n'+'\n\n'.join('enum '+n+' {\n  '+'\n  '.join(v)+'\n}' for n,v in enums.items())+'\n\n'+'\n\n'.join(models)+'\n')
print(f'Wrote {len(models)} tables, {len(enums)} enums. Inferred field types: {", ".join(inferred)}')
